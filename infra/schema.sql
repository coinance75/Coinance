-- ============================================================================
-- Coinance Exchange — PostgreSQL 16 / Supabase Schema v2 (infra/schema.sql)
-- ============================================================================
-- Compatible with:
--   1. Standalone PostgreSQL 16+ (e.g. Docker Compose postgres:16-alpine initdb)
--   2. Managed Supabase PostgreSQL (auth schema & roles pre-provisioned)
--
-- Design highlights:
--   * Idempotent DDL (CREATE SCHEMA/TABLE/INDEX IF NOT EXISTS, safe DO blocks)
--   * Multi-asset instruments catalog (Crypto, Forex, Metals & Commodities, Futures)
--   * Multi-wallet architecture (funding, spot, futures, hot, cold)
--   * Idempotent Spot (limit/market/stop-limit/oco, TIF, post_only) & Futures
--     (cross/isolated, reduce_only, trigger_price, TP/SL, ADL/liquidation fills)
--   * Double-entry general ledger with serialized balance_after computation
--   * P2P INR/USD Escrow state machine, locks, order chat & arbitration disputes
--   * Security center (sessions, device fingerprints, anti-phishing, whitelist)
--   * Immutable audit logs & regulatory/TDS/AML compliance events
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 0. Supabase / Standalone PostgreSQL Bootstrap Compatibility
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS auth;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END $$;

-- Standalone Postgres auth.users fallback (no-op when managed by Supabase)
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  phone text UNIQUE,
  encrypted_password text,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Resolve current actor UID from Supabase JWT claim or Node backend GUC
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid,
    NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );
$$;

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Auth Users & Profiles (Identity, Security, Tiered KYC)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE,
  phone text UNIQUE,
  display_name text,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'compliance')),
  kyc_status text NOT NULL DEFAULT 'unverified'
    CHECK (kyc_status IN ('unverified', 'pending', 'verified', 'rejected')),
  kyc_tier smallint NOT NULL DEFAULT 0 CHECK (kyc_tier BETWEEN 0 AND 3),
  two_factor_enabled boolean NOT NULL DEFAULT false,
  two_factor_secret_enc text,
  anti_phishing_code text
    CHECK (anti_phishing_code IS NULL OR char_length(anti_phishing_code) BETWEEN 3 AND 24),
  withdrawal_whitelist_enabled boolean NOT NULL DEFAULT false,
  country text,
  frozen boolean NOT NULL DEFAULT false,
  frozen_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_contact_present CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles (email) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles (phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_kyc_status ON public.profiles (kyc_status, kyc_tier);
CREATE INDEX IF NOT EXISTS idx_profiles_frozen ON public.profiles (frozen) WHERE frozen = true;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. User Sessions (Device Fingerprints, Refresh Rotation & Revocation)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL UNIQUE,
  token_family_id uuid NOT NULL DEFAULT gen_random_uuid(),
  device_fingerprint text NOT NULL,
  device_name text,
  browser text,
  os text,
  platform text,
  ip_hash text NOT NULL,
  user_agent text,
  location text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_active_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_active
  ON public.user_sessions (user_id, last_active_at DESC)
  WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_user_sessions_family
  ON public.user_sessions (token_family_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires
  ON public.user_sessions (expires_at);

-- ----------------------------------------------------------------------------
-- 3. Withdrawal Whitelist (Address Book & 24h Security Cooldown)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.withdrawal_whitelist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  asset text NOT NULL,
  network text NOT NULL,
  address text NOT NULL CHECK (char_length(trim(address)) >= 8),
  label text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  cooldown_until timestamptz,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_whitelist_user_asset_net_addr UNIQUE (user_id, asset, network, address)
);

CREATE INDEX IF NOT EXISTS idx_withdrawal_whitelist_user
  ON public.withdrawal_whitelist (user_id, asset, network)
  WHERE is_active = true;

-- ----------------------------------------------------------------------------
-- 4. Instruments (Multi-Asset Catalog Specifications)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.instruments (
  symbol text PRIMARY KEY,
  base text NOT NULL,
  quote text NOT NULL,
  name text NOT NULL,
  asset_class text NOT NULL CHECK (asset_class IN ('crypto', 'forex', 'commodity', 'futures')),
  category text NOT NULL
    CHECK (category IN ('Crypto Major', 'Crypto Minor', 'Metals & Commodities', 'Forex', 'Futures')),
  tick_size numeric(24, 12) NOT NULL CHECK (tick_size > 0),
  lot_size numeric(24, 12) NOT NULL CHECK (lot_size > 0),
  min_notional numeric(24, 8) NOT NULL DEFAULT 10 CHECK (min_notional >= 0),
  trading_hours text NOT NULL DEFAULT '24/7',
  max_leverage integer NOT NULL DEFAULT 1 CHECK (max_leverage BETWEEN 1 AND 125),
  maker_fee numeric(10, 6) NOT NULL DEFAULT 0.0008 CHECK (maker_fee >= 0),
  taker_fee numeric(10, 6) NOT NULL DEFAULT 0.001 CHECK (taker_fee >= 0),
  is_new_listing boolean NOT NULL DEFAULT false,
  is_paused boolean NOT NULL DEFAULT false,
  indicative_funding_rate numeric(12, 8),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_instruments_class_cat
  ON public.instruments (asset_class, category);
CREATE INDEX IF NOT EXISTS idx_instruments_active
  ON public.instruments (symbol) WHERE is_paused = false;

DROP TRIGGER IF EXISTS trg_instruments_updated_at ON public.instruments;
CREATE TRIGGER trg_instruments_updated_at
  BEFORE UPDATE ON public.instruments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Wallets (User Funding/Spot/Futures + Platform Hot/Cold Custody)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  asset text NOT NULL,
  wallet_type text NOT NULL CHECK (wallet_type IN ('funding', 'spot', 'futures', 'hot', 'cold')),
  balance numeric(30, 12) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  locked numeric(30, 12) NOT NULL DEFAULT 0 CHECK (locked >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallets_custody_owner_chk CHECK (
    (wallet_type IN ('hot', 'cold') AND user_id IS NULL)
    OR (wallet_type IN ('funding', 'spot', 'futures') AND user_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_wallets_user_asset_type
  ON public.wallets (user_id, asset, wallet_type)
  WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallets_platform_custody
  ON public.wallets (asset, wallet_type)
  WHERE user_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_wallets_user ON public.wallets (user_id) WHERE user_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_wallets_updated_at ON public.wallets;
CREATE TRIGGER trg_wallets_updated_at
  BEFORE UPDATE ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Idempotency Keys (Exactly-Once Order, Transfer & Settlement Guard)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  scope text NOT NULL,
  request_hash text NOT NULL,
  status text NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'completed', 'failed')),
  response_code integer,
  response_body jsonb,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_idempotency_user_scope_key UNIQUE (user_id, scope, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON public.idempotency_keys (expires_at);

-- ----------------------------------------------------------------------------
-- 7. Spot Orders & Spot Trades
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.spot_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol text NOT NULL REFERENCES public.instruments(symbol),
  base text NOT NULL,
  quote text NOT NULL DEFAULT 'USDT',
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  type text NOT NULL CHECK (type IN ('limit', 'market', 'stop-limit', 'oco')),
  tif text NOT NULL DEFAULT 'GTC' CHECK (tif IN ('GTC', 'IOC', 'FOK')),
  post_only boolean NOT NULL DEFAULT false,
  price numeric(30, 12) NOT NULL DEFAULT 0 CHECK (price >= 0),
  stop_price numeric(30, 12) CHECK (stop_price IS NULL OR stop_price > 0),
  oco_stop_price numeric(30, 12) CHECK (oco_stop_price IS NULL OR oco_stop_price > 0),
  amount numeric(30, 12) NOT NULL CHECK (amount > 0),
  filled numeric(30, 12) NOT NULL DEFAULT 0 CHECK (filled >= 0 AND filled <= amount),
  total numeric(30, 12) NOT NULL DEFAULT 0 CHECK (total >= 0),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'partial', 'filled', 'canceled', 'rejected')),
  client_order_id text,
  idempotency_key text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spot_orders_post_only_limit_chk CHECK (NOT post_only OR type = 'limit')
);

CREATE INDEX IF NOT EXISTS idx_spot_orders_user_created
  ON public.spot_orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_spot_orders_book
  ON public.spot_orders (symbol, side, status, price)
  WHERE status IN ('open', 'partial');
CREATE UNIQUE INDEX IF NOT EXISTS uq_spot_orders_user_client_id
  ON public.spot_orders (user_id, client_order_id)
  WHERE client_order_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_spot_orders_updated_at ON public.spot_orders;
CREATE TRIGGER trg_spot_orders_updated_at
  BEFORE UPDATE ON public.spot_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.spot_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.spot_orders(id) ON DELETE CASCADE,
  counter_order_id uuid REFERENCES public.spot_orders(id) ON DELETE SET NULL,
  symbol text NOT NULL REFERENCES public.instruments(symbol),
  base text NOT NULL,
  quote text NOT NULL DEFAULT 'USDT',
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  liquidity_role text NOT NULL DEFAULT 'taker' CHECK (liquidity_role IN ('maker', 'taker')),
  price numeric(30, 12) NOT NULL CHECK (price > 0),
  amount numeric(30, 12) NOT NULL CHECK (amount > 0),
  total numeric(30, 12) NOT NULL CHECK (total >= 0),
  fee numeric(30, 12) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  fee_asset text NOT NULL DEFAULT 'USDT',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_spot_trades_user_created
  ON public.spot_trades (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_spot_trades_symbol_created
  ON public.spot_trades (symbol, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_spot_trades_order
  ON public.spot_trades (order_id);

-- ----------------------------------------------------------------------------
-- 8. Perpetual Futures: Positions, Orders, Fills & Funding Rates
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.futures_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  symbol text NOT NULL REFERENCES public.instruments(symbol),
  base text NOT NULL,
  quote text NOT NULL DEFAULT 'USDT',
  side text NOT NULL CHECK (side IN ('long', 'short')),
  margin_mode text NOT NULL CHECK (margin_mode IN ('cross', 'isolated')),
  leverage integer NOT NULL CHECK (leverage BETWEEN 1 AND 125),
  margin numeric(30, 12) NOT NULL CHECK (margin >= 0),
  size numeric(30, 12) NOT NULL CHECK (size >= 0),
  qty numeric(30, 12) NOT NULL CHECK (qty >= 0),
  entry_price numeric(30, 12) NOT NULL CHECK (entry_price > 0),
  mark_price numeric(30, 12),
  liquidation_price numeric(30, 12),
  tp numeric(30, 12) NOT NULL DEFAULT 0 CHECK (tp >= 0),
  sl numeric(30, 12) NOT NULL DEFAULT 0 CHECK (sl >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'liquidated')),
  realized_pnl numeric(30, 12) NOT NULL DEFAULT 0,
  closed_pnl numeric(30, 12),
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fut_pos_user_status
  ON public.futures_positions (user_id, status, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_fut_pos_symbol_open
  ON public.futures_positions (symbol, side)
  WHERE status = 'open';

DROP TRIGGER IF EXISTS trg_futures_positions_updated_at ON public.futures_positions;
CREATE TRIGGER trg_futures_positions_updated_at
  BEFORE UPDATE ON public.futures_positions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.futures_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  position_id uuid REFERENCES public.futures_positions(id) ON DELETE SET NULL,
  symbol text NOT NULL REFERENCES public.instruments(symbol),
  base text NOT NULL,
  quote text NOT NULL DEFAULT 'USDT',
  side text NOT NULL CHECK (side IN ('long', 'short')),
  type text NOT NULL CHECK (type IN ('market', 'limit', 'stop', 'trigger')),
  margin_mode text NOT NULL CHECK (margin_mode IN ('cross', 'isolated')),
  leverage integer NOT NULL CHECK (leverage BETWEEN 1 AND 125),
  margin numeric(30, 12) NOT NULL DEFAULT 0 CHECK (margin >= 0),
  price numeric(30, 12) NOT NULL DEFAULT 0 CHECK (price >= 0),
  trigger_price numeric(30, 12) CHECK (trigger_price IS NULL OR trigger_price > 0),
  tp numeric(30, 12) NOT NULL DEFAULT 0 CHECK (tp >= 0),
  sl numeric(30, 12) NOT NULL DEFAULT 0 CHECK (sl >= 0),
  reduce_only boolean NOT NULL DEFAULT false,
  qty numeric(30, 12) NOT NULL CHECK (qty > 0),
  filled_qty numeric(30, 12) NOT NULL DEFAULT 0 CHECK (filled_qty >= 0 AND filled_qty <= qty),
  fee numeric(30, 12) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'triggered', 'filled', 'canceled', 'rejected')),
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fut_orders_user_created
  ON public.futures_orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fut_orders_open
  ON public.futures_orders (symbol, status, trigger_price)
  WHERE status = 'open';

DROP TRIGGER IF EXISTS trg_futures_orders_updated_at ON public.futures_orders;
CREATE TRIGGER trg_futures_orders_updated_at
  BEFORE UPDATE ON public.futures_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.futures_fills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.futures_orders(id) ON DELETE CASCADE,
  position_id uuid REFERENCES public.futures_positions(id) ON DELETE SET NULL,
  symbol text NOT NULL REFERENCES public.instruments(symbol),
  base text NOT NULL,
  quote text NOT NULL DEFAULT 'USDT',
  side text NOT NULL CHECK (side IN ('long', 'short')),
  type text NOT NULL CHECK (type IN ('market', 'limit', 'stop', 'trigger')),
  action text NOT NULL
    CHECK (action IN ('open', 'close', 'partial-close', 'reverse', 'liquidation', 'adl')),
  price numeric(30, 12) NOT NULL CHECK (price > 0),
  qty numeric(30, 12) NOT NULL CHECK (qty > 0),
  notional numeric(30, 12) NOT NULL CHECK (notional >= 0),
  fee numeric(30, 12) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  realized_pnl numeric(30, 12) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fut_fills_user_created
  ON public.futures_fills (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fut_fills_order
  ON public.futures_fills (order_id);
CREATE INDEX IF NOT EXISTS idx_fut_fills_position
  ON public.futures_fills (position_id) WHERE position_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.funding_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol text NOT NULL REFERENCES public.instruments(symbol) ON DELETE CASCADE,
  funding_rate numeric(14, 10) NOT NULL,
  mark_price numeric(30, 12) NOT NULL CHECK (mark_price > 0),
  index_price numeric(30, 12) NOT NULL CHECK (index_price > 0),
  funding_time timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_funding_rates_symbol_time UNIQUE (symbol, funding_time)
);

CREATE INDEX IF NOT EXISTS idx_funding_rates_symbol_time
  ON public.funding_rates (symbol, funding_time DESC);

-- ----------------------------------------------------------------------------
-- 9. Double-Entry General Ledger (account_head + balance_after)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id text NOT NULL,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_email text,
  account_head text NOT NULL CHECK (
    account_head IN (
      'user_liability',
      'fee_revenue',
      'hot_wallet',
      'cold_wallet',
      'tds_payable',
      'tax_gst_payable',
      'insurance_fund',
      'withdrawal_fee',
      'p2p_escrow'
    )
  ),
  event_type text NOT NULL CHECK (
    event_type IN (
      'spot_trade_fee',
      'futures_funding_fee',
      'futures_fee',
      'deposit',
      'withdrawal',
      'withdrawal_fee',
      'manual_adjustment',
      'liquidation',
      'adl',
      'transfer',
      'tds_deduction',
      'tax_gst_accrual',
      'cold_wallet_sweep',
      'p2p_escrow_lock',
      'p2p_escrow_release',
      'p2p_fee',
      'card_onramp_fee'
    )
  ),
  asset text NOT NULL DEFAULT 'USDT',
  symbol text,
  debit numeric(30, 12) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric(30, 12) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  balance_after numeric(30, 12) NOT NULL DEFAULT 0,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_entries_nonzero_chk CHECK (debit > 0 OR credit > 0)
);

CREATE INDEX IF NOT EXISTS idx_ledger_entry_id ON public.ledger_entries (entry_id);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON public.ledger_entries (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_head_asset_created
  ON public.ledger_entries (account_head, asset, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_event ON public.ledger_entries (event_type, created_at DESC);

CREATE OR REPLACE FUNCTION public.ledger_compute_balance_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev numeric(30, 12) := 0;
  v_delta numeric(30, 12) := 0;
BEGIN
  -- Serialize balance_after computation per (account_head, asset)
  PERFORM pg_advisory_xact_lock(hashtext('ledger_' || NEW.account_head || '_' || NEW.asset));

  SELECT balance_after INTO v_prev
  FROM public.ledger_entries
  WHERE account_head = NEW.account_head AND asset = NEW.asset
  ORDER BY created_at DESC, id DESC
  LIMIT 1;

  -- Asset accounts (hot/cold wallet) increase on debit; liability/equity/fund accounts on credit
  v_delta := CASE
    WHEN NEW.account_head IN ('hot_wallet', 'cold_wallet')
      THEN COALESCE(NEW.debit, 0) - COALESCE(NEW.credit, 0)
    ELSE COALESCE(NEW.credit, 0) - COALESCE(NEW.debit, 0)
  END;

  NEW.balance_after := COALESCE(v_prev, 0) + v_delta;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_balance_after ON public.ledger_entries;
CREATE TRIGGER trg_ledger_balance_after
  BEFORE INSERT ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.ledger_compute_balance_after();

-- ----------------------------------------------------------------------------
-- 10. P2P INR/USD Marketplace, Escrow Locks, Chat & Arbitration Disputes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.p2p_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  merchant_name text NOT NULL,
  verified_merchant boolean NOT NULL DEFAULT false,
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  crypto text NOT NULL CHECK (crypto IN ('USDT', 'BTC', 'ETH')),
  fiat text NOT NULL DEFAULT 'INR' CHECK (fiat IN ('INR', 'USD')),
  unit_fiat_price numeric(24, 8) NOT NULL CHECK (unit_fiat_price > 0),
  available_crypto numeric(30, 12) NOT NULL CHECK (available_crypto >= 0),
  min_fiat numeric(24, 2) NOT NULL CHECK (min_fiat > 0),
  max_fiat numeric(24, 2) NOT NULL CHECK (max_fiat >= min_fiat),
  payment_methods text[] NOT NULL CHECK (cardinality(payment_methods) > 0),
  payment_handle text NOT NULL,
  terms text,
  completion_rate numeric(5, 2) NOT NULL DEFAULT 100.00 CHECK (completion_rate BETWEEN 0 AND 100),
  avg_release_min integer NOT NULL DEFAULT 5 CHECK (avg_release_min > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_p2p_offers_market
  ON public.p2p_offers (side, crypto, fiat, unit_fiat_price)
  WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_p2p_offers_merchant ON public.p2p_offers (merchant_id);

DROP TRIGGER IF EXISTS trg_p2p_offers_updated_at ON public.p2p_offers;
CREATE TRIGGER trg_p2p_offers_updated_at
  BEFORE UPDATE ON public.p2p_offers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.p2p_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_ref text NOT NULL UNIQUE,
  offer_id uuid NOT NULL REFERENCES public.p2p_offers(id) ON DELETE RESTRICT,
  buyer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  crypto text NOT NULL CHECK (crypto IN ('USDT', 'BTC', 'ETH')),
  fiat text NOT NULL DEFAULT 'INR' CHECK (fiat IN ('INR', 'USD')),
  unit_fiat_price numeric(24, 8) NOT NULL CHECK (unit_fiat_price > 0),
  crypto_amount numeric(30, 12) NOT NULL CHECK (crypto_amount > 0),
  fiat_amount numeric(24, 2) NOT NULL CHECK (fiat_amount > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('UPI', 'IMPS', 'Bank Transfer')),
  utr_ref text,
  proof_url text,
  escrow_state text NOT NULL DEFAULT 'awaiting_payment' CHECK (
    escrow_state IN (
      'awaiting_payment',
      'escrow_locked_paid',
      'released',
      'disputed',
      'canceled',
      'expired'
    )
  ),
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  released_at timestamptz,
  canceled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT p2p_orders_distinct_parties CHECK (buyer_id <> seller_id)
);

CREATE INDEX IF NOT EXISTS idx_p2p_orders_buyer ON public.p2p_orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_p2p_orders_seller ON public.p2p_orders (seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_p2p_orders_active
  ON public.p2p_orders (escrow_state, expires_at)
  WHERE escrow_state IN ('awaiting_payment', 'escrow_locked_paid', 'disputed');

DROP TRIGGER IF EXISTS trg_p2p_orders_updated_at ON public.p2p_orders;
CREATE TRIGGER trg_p2p_orders_updated_at
  BEFORE UPDATE ON public.p2p_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.p2p_escrow_locks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.p2p_orders(id) ON DELETE CASCADE,
  wallet_id uuid NOT NULL REFERENCES public.wallets(id) ON DELETE RESTRICT,
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  asset text NOT NULL,
  locked_amount numeric(30, 12) NOT NULL CHECK (locked_amount > 0),
  status text NOT NULL DEFAULT 'locked'
    CHECK (status IN ('locked', 'released_to_buyer', 'refunded_to_seller', 'frozen_dispute')),
  locked_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_p2p_escrow_locks_seller
  ON public.p2p_escrow_locks (seller_id, status);

CREATE TABLE IF NOT EXISTS public.p2p_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.p2p_orders(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_role text NOT NULL CHECK (sender_role IN ('buyer', 'seller', 'system', 'arbitrator')),
  message text NOT NULL CHECK (char_length(trim(message)) > 0),
  attachment_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_p2p_chat_order_created
  ON public.p2p_chat_messages (order_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.p2p_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id text NOT NULL UNIQUE,
  order_id uuid NOT NULL UNIQUE REFERENCES public.p2p_orders(id) ON DELETE CASCADE,
  raised_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reason text NOT NULL,
  evidence_note text,
  evidence_urls text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'under_review', 'resolved_buyer', 'resolved_seller', 'dismissed')),
  assigned_admin_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_p2p_disputes_status
  ON public.p2p_disputes (status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 11. Audit Logs & Compliance Events (Immutable Governance & Indian VDA/TDS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL DEFAULT 'user'
    CHECK (actor_role IN ('user', 'admin', 'compliance', 'system', 'service')),
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  ip_hash text,
  user_agent text,
  request_id text,
  before_state jsonb,
  after_state jsonb,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource
  ON public.audit_logs (resource_type, resource_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS public.compliance_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_kind text NOT NULL CHECK (
    event_kind IN (
      'kyc_submission',
      'kyc_approval',
      'kyc_rejection',
      'tds_194s_deduction',
      'gst_accrual',
      'aml_flag',
      'sanctions_screen',
      'withdrawal_review',
      'account_freeze',
      'p2p_arbitration'
    )
  ),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'high', 'critical')),
  jurisdiction text NOT NULL DEFAULT 'IN',
  reference_table text,
  reference_id uuid,
  amount_usd numeric(24, 8),
  amount_inr numeric(24, 2),
  status text NOT NULL DEFAULT 'recorded'
    CHECK (status IN ('recorded', 'pending_review', 'cleared', 'escalated', 'reported')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_compliance_user ON public.compliance_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_compliance_status_sev
  ON public.compliance_events (status, severity, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_compliance_kind ON public.compliance_events (event_kind, created_at DESC);

-- ----------------------------------------------------------------------------
-- 12. Supporting Platform Tables (Transactions, Copy Trades, System Settings)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  asset text NOT NULL,
  type text NOT NULL CHECK (type IN ('deposit', 'withdraw', 'transfer')),
  network text NOT NULL,
  amount numeric(30, 12) NOT NULL CHECK (amount > 0),
  fee numeric(30, 12) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  address text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'rejected')),
  tx_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_created
  ON public.transactions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.copy_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  trader_id text NOT NULL,
  trader_name text NOT NULL,
  amount numeric(30, 12) NOT NULL CHECK (amount > 0),
  stop_loss_pct numeric(6, 2) NOT NULL CHECK (stop_loss_pct > 0 AND stop_loss_pct <= 100),
  pnl numeric(30, 12) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped')),
  started_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_copy_trades_user ON public.copy_trades (user_id, status);

CREATE TABLE IF NOT EXISTS public.system_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  spot_maker_fee numeric(10, 6) NOT NULL DEFAULT 0.001,
  spot_taker_fee numeric(10, 6) NOT NULL DEFAULT 0.001,
  futures_maker_fee numeric(10, 6) NOT NULL DEFAULT 0.0002,
  futures_taker_fee numeric(10, 6) NOT NULL DEFAULT 0.0005,
  withdrawal_fee_usdt numeric(24, 8) NOT NULL DEFAULT 1,
  paused_pairs text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

INSERT INTO public.system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 13. Row-Level Security (RLS) Policies & Architecture Notes
-- ----------------------------------------------------------------------------
-- RLS NOTES:
--   1. Supabase client sessions authenticate as role `authenticated` with
--      JWT sub mapped to `auth.uid()`. All user-owned tables restrict SELECT
--      and mutations to `auth.uid() = user_id` (or `buyer_id` / `seller_id`
--      for P2P orders, chat, and disputes).
--   2. Privileged profile fields (`role`, `frozen`, `kyc_status`, `kyc_tier`)
--      must only be mutated by `service_role` or `SECURITY DEFINER` RPCs
--      (see supabase/migrations/20261129113000_phase7_security_ledger_rpcs.sql).
--   3. The Node 24 backend server (`backend/src/server.ts`) connects as a
--      trusted service principal (`service_role` or DB owner with BYPASSRLS)
--      for matching, liquidation, ADL, and P2P escrow settlement, and sets
--      `SET LOCAL app.current_user_id = '<uuid>'` when executing user-scoped
--      queries under an unprivileged connection pool.
--   4. `ledger_entries`, `audit_logs`, and `compliance_events` are append-only
--      for application roles (no UPDATE/DELETE grants to `authenticated`).
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawal_whitelist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spot_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spot_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.futures_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.futures_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.futures_fills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funding_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p2p_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p2p_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p2p_escrow_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p2p_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.p2p_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compliance_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copy_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

-- Public catalog / reference market data readable by authenticated & anon clients
DROP POLICY IF EXISTS instruments_select_all ON public.instruments;
CREATE POLICY instruments_select_all ON public.instruments FOR SELECT USING (true);

DROP POLICY IF EXISTS funding_rates_select_all ON public.funding_rates;
CREATE POLICY funding_rates_select_all ON public.funding_rates FOR SELECT USING (true);

DROP POLICY IF EXISTS settings_select_authenticated ON public.system_settings;
CREATE POLICY settings_select_authenticated ON public.system_settings
  FOR SELECT TO authenticated USING (true);

-- Owner-scoped policies (with admin override for oversight)
DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
CREATE POLICY profiles_select_own_or_admin ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS user_sessions_own ON public.user_sessions;
CREATE POLICY user_sessions_own ON public.user_sessions
  FOR ALL TO authenticated
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS whitelist_own ON public.withdrawal_whitelist;
CREATE POLICY whitelist_own ON public.withdrawal_whitelist
  FOR ALL TO authenticated
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS wallets_select_own_or_admin ON public.wallets;
CREATE POLICY wallets_select_own_or_admin ON public.wallets
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS idempotency_own ON public.idempotency_keys;
CREATE POLICY idempotency_own ON public.idempotency_keys
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS spot_orders_own_or_admin ON public.spot_orders;
CREATE POLICY spot_orders_own_or_admin ON public.spot_orders
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS spot_trades_own_or_admin ON public.spot_trades;
CREATE POLICY spot_trades_own_or_admin ON public.spot_trades
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS fut_positions_own_or_admin ON public.futures_positions;
CREATE POLICY fut_positions_own_or_admin ON public.futures_positions
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS fut_orders_own_or_admin ON public.futures_orders;
CREATE POLICY fut_orders_own_or_admin ON public.futures_orders
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS fut_fills_own_or_admin ON public.futures_fills;
CREATE POLICY fut_fills_own_or_admin ON public.futures_fills
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS ledger_select_own_or_admin ON public.ledger_entries;
CREATE POLICY ledger_select_own_or_admin ON public.ledger_entries
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

-- P2P marketplace visibility & counterparty access
DROP POLICY IF EXISTS p2p_offers_select_active ON public.p2p_offers;
CREATE POLICY p2p_offers_select_active ON public.p2p_offers
  FOR SELECT TO authenticated
  USING (is_active = true OR auth.uid() = merchant_id OR public.is_admin());

DROP POLICY IF EXISTS p2p_offers_manage_own ON public.p2p_offers;
CREATE POLICY p2p_offers_manage_own ON public.p2p_offers
  FOR ALL TO authenticated
  USING (auth.uid() = merchant_id OR public.is_admin())
  WITH CHECK (auth.uid() = merchant_id OR public.is_admin());

DROP POLICY IF EXISTS p2p_orders_parties_or_admin ON public.p2p_orders;
CREATE POLICY p2p_orders_parties_or_admin ON public.p2p_orders
  FOR SELECT TO authenticated
  USING (auth.uid() IN (buyer_id, seller_id) OR public.is_admin());

DROP POLICY IF EXISTS p2p_escrow_parties_or_admin ON public.p2p_escrow_locks;
CREATE POLICY p2p_escrow_parties_or_admin ON public.p2p_escrow_locks
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.p2p_orders o
      WHERE o.id = order_id AND auth.uid() IN (o.buyer_id, o.seller_id)
    )
  );

DROP POLICY IF EXISTS p2p_chat_parties_or_admin ON public.p2p_chat_messages;
CREATE POLICY p2p_chat_parties_or_admin ON public.p2p_chat_messages
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.p2p_orders o
      WHERE o.id = order_id AND auth.uid() IN (o.buyer_id, o.seller_id)
    )
  );

DROP POLICY IF EXISTS p2p_disputes_parties_or_admin ON public.p2p_disputes;
CREATE POLICY p2p_disputes_parties_or_admin ON public.p2p_disputes
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.p2p_orders o
      WHERE o.id = order_id AND auth.uid() IN (o.buyer_id, o.seller_id)
    )
  );

-- Audit & compliance read-only for admins / compliance officers
DROP POLICY IF EXISTS audit_logs_admin_select ON public.audit_logs;
CREATE POLICY audit_logs_admin_select ON public.audit_logs
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS compliance_events_admin_select ON public.compliance_events;
CREATE POLICY compliance_events_admin_select ON public.compliance_events
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'compliance'
    )
  );

DROP POLICY IF EXISTS transactions_own_or_admin ON public.transactions;
CREATE POLICY transactions_own_or_admin ON public.transactions
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS copy_trades_own_or_admin ON public.copy_trades;
CREATE POLICY copy_trades_own_or_admin ON public.copy_trades
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.is_admin());

-- Baseline privileges for Supabase API roles
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON public.instruments, public.funding_rates TO anon, authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;

COMMIT;
