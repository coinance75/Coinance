/*
# Phase 7: Security Hardening, Atomic Trading/Wallet RPCs, & Automated Double-Entry Ledger

## Overview
Resolves critical RLS, auth signup, wallet atomicity, and double-entry accounting gaps:
1. Auto-creates `profiles` and starter `wallets` (+ initial ledger entries) on `auth.users` signup via trigger, plus safe `profiles_insert_own` policy.
2. Locks down `profiles` updates so non-admins cannot modify `role`, `frozen`, `kyc_status`, or `kyc_tier` directly; adds `submit_kyc()` RPC for safe `unverified -> pending` transitions.
3. Adds missing admin policies: `wallets_insert_admin`, `spot_orders_update_admin`, `fut_pos_update_admin`.
4. Adds `running_balance` column + `BEFORE INSERT` trigger on `ledger_entries` computing exact per-account running balances (`hot_wallet` as asset `debit - credit`; liability/revenue/fund accounts as `credit - debit`).
5. Provides atomic `SECURITY DEFINER` RPCs for all financial operations (`record_deposit`, `request_withdrawal`, `transfer_wallet`, `place_spot_order`, `fill_spot_order`, `cancel_spot_order`, `open_futures_position`, `close_futures_position`, `start_copy_trade`, `stop_copy_trade`, `admin_adjust_balance`, `admin_approve_withdrawal`, `admin_reject_withdrawal`, `admin_force_cancel_order`) enforcing `frozen`, `paused_pairs`, `system_settings` fees, and double-entry `ledger_entries`.
*/

-- ─── 1. Harden is_admin() search_path ───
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

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ─── 2. Ledger running_balance column, backfill & trigger ───
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ledger_entries' AND column_name = 'running_balance'
  ) THEN
    ALTER TABLE public.ledger_entries ADD COLUMN running_balance numeric NOT NULL DEFAULT 0;
  END IF;
END $$;

WITH ordered AS (
  SELECT
    id,
    SUM(
      CASE
        WHEN account_head = 'hot_wallet' THEN COALESCE(debit, 0) - COALESCE(credit, 0)
        ELSE COALESCE(credit, 0) - COALESCE(debit, 0)
      END
    ) OVER (PARTITION BY account_head ORDER BY created_at ASC, id ASC) AS calc_balance
  FROM public.ledger_entries
)
UPDATE public.ledger_entries le
SET running_balance = ordered.calc_balance
FROM ordered
WHERE le.id = ordered.id;

CREATE OR REPLACE FUNCTION public.ledger_compute_running_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev numeric := 0;
  v_delta numeric := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ledger_' || NEW.account_head));

  SELECT running_balance INTO v_prev
  FROM public.ledger_entries
  WHERE account_head = NEW.account_head
  ORDER BY created_at DESC, id DESC
  LIMIT 1;

  v_delta := CASE
    WHEN NEW.account_head = 'hot_wallet' THEN COALESCE(NEW.debit, 0) - COALESCE(NEW.credit, 0)
    ELSE COALESCE(NEW.credit, 0) - COALESCE(NEW.debit, 0)
  END;

  NEW.running_balance := COALESCE(v_prev, 0) + v_delta;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_running_balance ON public.ledger_entries;
CREATE TRIGGER trg_ledger_running_balance
BEFORE INSERT ON public.ledger_entries
FOR EACH ROW
EXECUTE FUNCTION public.ledger_compute_running_balance();

-- Internal helper to write a single ledger row
CREATE OR REPLACE FUNCTION public.insert_ledger_row(
  p_entry_id text,
  p_user_id uuid,
  p_user_email text,
  p_head text,
  p_event text,
  p_symbol text,
  p_debit numeric,
  p_credit numeric,
  p_meta jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.ledger_entries (
    entry_id, user_id, user_email, account_head, event_type, symbol, debit, credit, metadata
  ) VALUES (
    p_entry_id, p_user_id, p_user_email, p_head, p_event, p_symbol,
    ROUND(COALESCE(p_debit, 0), 8), ROUND(COALESCE(p_credit, 0), 8), p_meta
  );
END;
$$;

-- ─── 3. Profiles RLS lockdown + auto-create trigger on auth.users ───
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
ON public.profiles FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = id
  AND role = 'user'
  AND frozen = false
  AND kyc_status = 'unverified'
  AND kyc_tier = 0
);

DROP POLICY IF EXISTS "profiles_update_admin" ON public.profiles;
CREATE POLICY "profiles_update_admin"
ON public.profiles FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
ON public.profiles FOR UPDATE TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow privileged DB sessions (triggers, service_role, migrations) and admins
  IF current_setting('role', true) = 'service_role'
     OR auth.uid() IS NULL
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Cannot modify role';
  END IF;
  IF NEW.frozen IS DISTINCT FROM OLD.frozen THEN
    RAISE EXCEPTION 'Cannot modify frozen status';
  END IF;
  IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status OR NEW.kyc_tier IS DISTINCT FROM OLD.kyc_tier THEN
    RAISE EXCEPTION 'Cannot modify KYC status directly';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged_columns
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.protect_profile_privileged_columns();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_display_name text;
  v_entry_id text;
  v_seeded_total numeric := 0;
  v_row record;
BEGIN
  v_display_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Trader'
  );

  INSERT INTO public.profiles (id, email, display_name, role, kyc_status, kyc_tier, two_factor_enabled, frozen)
  VALUES (NEW.id, NEW.email, v_display_name, 'user', 'unverified', 0, false, false)
  ON CONFLICT (id) DO NOTHING;

  -- Seed starter demo wallets only if the user has no USDT wallets yet
  FOR v_row IN
    SELECT * FROM (VALUES
      ('USDT', 'funding', 50000::numeric),
      ('USDT', 'spot', 10000::numeric),
      ('USDT', 'futures', 10000::numeric)
    ) AS t(asset, wallet_type, balance)
  LOOP
    INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
    VALUES (NEW.id, v_row.asset, v_row.wallet_type, v_row.balance, 0)
    ON CONFLICT (user_id, asset, wallet_type) DO NOTHING;

    IF FOUND THEN
      v_seeded_total := v_seeded_total + v_row.balance;
    END IF;
  END LOOP;

  IF v_seeded_total > 0 THEN
    v_entry_id := 'LED-INIT-' || REPLACE(NEW.id::text, '-', '');
    PERFORM public.insert_ledger_row(
      v_entry_id, NEW.id, NEW.email, 'hot_wallet', 'deposit', 'USDT', v_seeded_total, 0,
      jsonb_build_object('source', 'signup_seed')
    );
    PERFORM public.insert_ledger_row(
      v_entry_id, NEW.id, NEW.email, 'user_liability', 'deposit', 'USDT', 0, v_seeded_total,
      jsonb_build_object('source', 'signup_seed')
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();

-- Safe KYC submission RPC (unverified -> pending only)
CREATE OR REPLACE FUNCTION public.submit_kyc(p_country text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;
  IF v_profile.frozen THEN
    RAISE EXCEPTION 'Account is frozen';
  END IF;
  IF v_profile.kyc_status <> 'unverified' THEN
    RETURN;
  END IF;

  UPDATE public.profiles
  SET
    kyc_status = 'pending',
    kyc_tier = GREATEST(kyc_tier, 1),
    country = COALESCE(NULLIF(TRIM(p_country), ''), country),
    updated_at = now()
  WHERE id = v_uid;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_kyc(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_kyc(text) TO authenticated;

-- ─── 4. Missing Admin RLS policies ───
DROP POLICY IF EXISTS "wallets_insert_admin" ON public.wallets;
CREATE POLICY "wallets_insert_admin"
ON public.wallets FOR INSERT TO authenticated
WITH CHECK (public.is_admin() OR auth.uid() = user_id);

DROP POLICY IF EXISTS "spot_orders_update_admin" ON public.spot_orders;
CREATE POLICY "spot_orders_update_admin"
ON public.spot_orders FOR UPDATE TO authenticated
USING (public.is_admin() OR auth.uid() = user_id)
WITH CHECK (public.is_admin() OR auth.uid() = user_id);

DROP POLICY IF EXISTS "fut_pos_update_admin" ON public.futures_positions;
CREATE POLICY "fut_pos_update_admin"
ON public.futures_positions FOR UPDATE TO authenticated
USING (public.is_admin() OR auth.uid() = user_id)
WITH CHECK (public.is_admin() OR auth.uid() = user_id);

-- ─── 5. Internal wallet & profile guard helpers ───
CREATE OR REPLACE FUNCTION public.assert_user_active(p_uid uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_frozen boolean;
BEGIN
  IF p_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT email, frozen INTO v_email, v_frozen
  FROM public.profiles
  WHERE id = p_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;
  IF v_frozen THEN
    RAISE EXCEPTION 'Account is frozen';
  END IF;

  RETURN v_email;
END;
$$;

-- ─── 6. Wallet RPCs: deposit, withdrawal, transfer ───
CREATE OR REPLACE FUNCTION public.record_deposit(
  p_asset text,
  p_network text,
  p_amount numeric,
  p_address text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_tx_id uuid;
  v_tx_hash text;
  v_entry_id text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;

  v_email := public.assert_user_active(v_uid);

  INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
  VALUES (v_uid, p_asset, 'funding', p_amount, 0)
  ON CONFLICT (user_id, asset, wallet_type)
  DO UPDATE SET balance = public.wallets.balance + EXCLUDED.balance;

  v_tx_hash := '0x' || substr(md5(gen_random_uuid()::text), 1, 16);

  INSERT INTO public.transactions (user_id, asset, type, network, amount, fee, address, status, tx_hash)
  VALUES (v_uid, p_asset, 'deposit', p_network, p_amount, 0, p_address, 'completed', v_tx_hash)
  RETURNING id INTO v_tx_id;

  v_entry_id := 'LED-DEP-' || substr(REPLACE(v_tx_id::text, '-', ''), 1, 12);
  PERFORM public.insert_ledger_row(
    v_entry_id, v_uid, v_email, 'hot_wallet', 'deposit', p_asset, p_amount, 0,
    jsonb_build_object('txId', v_tx_id, 'network', p_network, 'txHash', v_tx_hash)
  );
  PERFORM public.insert_ledger_row(
    v_entry_id, v_uid, v_email, 'user_liability', 'deposit', p_asset, 0, p_amount,
    jsonb_build_object('txId', v_tx_id, 'network', p_network, 'txHash', v_tx_hash)
  );

  RETURN v_tx_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_asset text,
  p_network text,
  p_amount numeric,
  p_address text,
  p_fee numeric DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_wallet record;
  v_fee numeric;
  v_sys_fee numeric;
  v_total numeric;
  v_tx_id uuid;
  v_tx_hash text;
  v_entry_id text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;
  IF p_address IS NULL OR LENGTH(TRIM(p_address)) = 0 THEN
    RAISE EXCEPTION 'Withdrawal address is required';
  END IF;

  v_email := public.assert_user_active(v_uid);

  SELECT withdrawal_fee_usdt INTO v_sys_fee FROM public.system_settings WHERE id = 1;
  IF p_asset = 'USDT' THEN
    v_fee := COALESCE(v_sys_fee, p_fee, 1);
  ELSE
    v_fee := GREATEST(COALESCE(p_fee, 0), 0);
  END IF;
  v_total := p_amount + v_fee;

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = v_uid AND asset = p_asset AND wallet_type = 'funding'
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.balance < v_total THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  UPDATE public.wallets
  SET balance = balance - v_total
  WHERE id = v_wallet.id;

  v_tx_hash := '0x' || substr(md5(gen_random_uuid()::text), 1, 16);

  INSERT INTO public.transactions (user_id, asset, type, network, amount, fee, address, status, tx_hash)
  VALUES (v_uid, p_asset, 'withdraw', p_network, p_amount, v_fee, TRIM(p_address), 'pending', v_tx_hash)
  RETURNING id INTO v_tx_id;

  v_entry_id := 'LED-WDR-' || substr(REPLACE(v_tx_id::text, '-', ''), 1, 12);
  PERFORM public.insert_ledger_row(
    v_entry_id, v_uid, v_email, 'user_liability', 'withdrawal', p_asset, v_total, 0,
    jsonb_build_object('txId', v_tx_id, 'network', p_network, 'status', 'pending')
  );
  PERFORM public.insert_ledger_row(
    v_entry_id, v_uid, v_email, 'hot_wallet', 'withdrawal', p_asset, 0, p_amount,
    jsonb_build_object('txId', v_tx_id, 'network', p_network, 'status', 'pending')
  );
  IF v_fee > 0 THEN
    PERFORM public.insert_ledger_row(
      v_entry_id, v_uid, v_email, 'withdrawal_fee', 'withdrawal_fee', p_asset, 0, v_fee,
      jsonb_build_object('txId', v_tx_id, 'network', p_network)
    );
  END IF;

  RETURN v_tx_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_wallet(
  p_asset text,
  p_from text,
  p_to text,
  p_amount numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_from_wallet record;
  v_tx_id uuid;
  v_entry_id text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;
  IF p_from = p_to THEN
    RAISE EXCEPTION 'Cannot transfer to the same wallet';
  END IF;
  IF p_from NOT IN ('funding', 'spot', 'futures') OR p_to NOT IN ('funding', 'spot', 'futures') THEN
    RAISE EXCEPTION 'Invalid wallet type';
  END IF;

  v_email := public.assert_user_active(v_uid);

  SELECT * INTO v_from_wallet
  FROM public.wallets
  WHERE user_id = v_uid AND asset = p_asset AND wallet_type = p_from
  FOR UPDATE;

  IF NOT FOUND OR v_from_wallet.balance < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  UPDATE public.wallets
  SET balance = balance - p_amount
  WHERE id = v_from_wallet.id;

  INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
  VALUES (v_uid, p_asset, p_to, p_amount, 0)
  ON CONFLICT (user_id, asset, wallet_type)
  DO UPDATE SET balance = public.wallets.balance + EXCLUDED.balance;

  INSERT INTO public.transactions (user_id, asset, type, network, amount, fee, address, status)
  VALUES (v_uid, p_asset, 'transfer', p_from || '->' || p_to, p_amount, 0, NULL, 'completed')
  RETURNING id INTO v_tx_id;

  v_entry_id := 'LED-XFR-' || substr(REPLACE(v_tx_id::text, '-', ''), 1, 12);
  PERFORM public.insert_ledger_row(
    v_entry_id, v_uid, v_email, 'user_liability', 'transfer', p_asset, p_amount, 0,
    jsonb_build_object('txId', v_tx_id, 'from', p_from, 'to', p_to)
  );
  PERFORM public.insert_ledger_row(
    v_entry_id, v_uid, v_email, 'user_liability', 'transfer', p_asset, 0, p_amount,
    jsonb_build_object('txId', v_tx_id, 'from', p_from, 'to', p_to)
  );

  RETURN v_tx_id;
END;
$$;

-- ─── 7. Spot Trading RPCs: place, fill, cancel ───
CREATE OR REPLACE FUNCTION public.place_spot_order(
  p_symbol text,
  p_base text,
  p_quote text,
  p_side text,
  p_type text,
  p_price numeric,
  p_stop_price numeric,
  p_amount numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_settings record;
  v_total numeric;
  v_fee_rate numeric;
  v_fee numeric := 0;
  v_wallet record;
  v_order public.spot_orders;
  v_trade public.spot_trades;
  v_entry_id text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;
  IF p_price IS NULL OR p_price <= 0 THEN
    RAISE EXCEPTION 'Price must be greater than 0';
  END IF;
  IF p_type = 'stop-limit' AND (p_stop_price IS NULL OR p_stop_price <= 0) THEN
    RAISE EXCEPTION 'Stop price is required';
  END IF;

  v_email := public.assert_user_active(v_uid);

  SELECT * INTO v_settings FROM public.system_settings WHERE id = 1;
  IF FOUND AND p_symbol = ANY(v_settings.paused_pairs) THEN
    RAISE EXCEPTION '% trading is currently paused', p_symbol;
  END IF;

  v_total := p_price * p_amount;
  v_fee_rate := COALESCE(v_settings.spot_taker_fee, 0.001);

  -- Lock & verify wallet balance
  IF p_side = 'buy' THEN
    SELECT * INTO v_wallet
    FROM public.wallets
    WHERE user_id = v_uid AND asset = p_quote AND wallet_type = 'spot'
    FOR UPDATE;

    IF NOT FOUND OR v_wallet.balance < v_total THEN
      RAISE EXCEPTION 'Insufficient % balance', p_quote;
    END IF;
  ELSE
    SELECT * INTO v_wallet
    FROM public.wallets
    WHERE user_id = v_uid AND asset = p_base AND wallet_type = 'spot'
    FOR UPDATE;

    IF NOT FOUND OR v_wallet.balance < p_amount THEN
      RAISE EXCEPTION 'Insufficient % balance', p_base;
    END IF;
  END IF;

  IF p_type = 'market' THEN
    v_fee := v_total * v_fee_rate;

    IF p_side = 'buy' THEN
      UPDATE public.wallets SET balance = balance - v_total WHERE id = v_wallet.id;
      INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
      VALUES (v_uid, p_base, 'spot', p_amount * (1 - v_fee_rate), 0)
      ON CONFLICT (user_id, asset, wallet_type)
      DO UPDATE SET balance = public.wallets.balance + EXCLUDED.balance;
    ELSE
      UPDATE public.wallets SET balance = balance - p_amount WHERE id = v_wallet.id;
      INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
      VALUES (v_uid, p_quote, 'spot', v_total * (1 - v_fee_rate), 0)
      ON CONFLICT (user_id, asset, wallet_type)
      DO UPDATE SET balance = public.wallets.balance + EXCLUDED.balance;
    END IF;

    INSERT INTO public.spot_orders (
      user_id, symbol, base, quote, side, type, price, stop_price, amount, filled, total, status
    ) VALUES (
      v_uid, p_symbol, p_base, p_quote, p_side, p_type, p_price, NULL, p_amount, p_amount, v_total, 'filled'
    )
    RETURNING * INTO v_order;

    INSERT INTO public.spot_trades (
      user_id, order_id, symbol, base, side, price, amount, total, fee
    ) VALUES (
      v_uid, v_order.id, p_symbol, p_base, p_side, p_price, p_amount, v_total, v_fee
    )
    RETURNING * INTO v_trade;

    IF v_fee > 0 THEN
      v_entry_id := 'LED-SPT-' || substr(REPLACE(v_trade.id::text, '-', ''), 1, 12);
      PERFORM public.insert_ledger_row(
        v_entry_id, v_uid, v_email, 'user_liability', 'spot_trade_fee', p_symbol, v_fee, 0,
        jsonb_build_object('orderId', v_order.id, 'tradeId', v_trade.id, 'side', p_side)
      );
      PERFORM public.insert_ledger_row(
        v_entry_id, v_uid, v_email, 'fee_revenue', 'spot_trade_fee', p_symbol, 0, v_fee,
        jsonb_build_object('orderId', v_order.id, 'tradeId', v_trade.id, 'side', p_side)
      );
    END IF;

    RETURN jsonb_build_object('order', to_jsonb(v_order), 'trade', to_jsonb(v_trade));
  ELSE
    -- Open limit / stop-limit order: lock funds in spot wallet
    IF p_side = 'buy' THEN
      UPDATE public.wallets
      SET balance = balance - v_total, locked = locked + v_total
      WHERE id = v_wallet.id;
    ELSE
      UPDATE public.wallets
      SET balance = balance - p_amount, locked = locked + p_amount
      WHERE id = v_wallet.id;
    END IF;

    INSERT INTO public.spot_orders (
      user_id, symbol, base, quote, side, type, price, stop_price, amount, filled, total, status
    ) VALUES (
      v_uid, p_symbol, p_base, p_quote, p_side, p_type, p_price, p_stop_price, p_amount, 0, v_total, 'open'
    )
    RETURNING * INTO v_order;

    RETURN jsonb_build_object('order', to_jsonb(v_order), 'trade', NULL);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fill_spot_order(
  p_order_id uuid,
  p_fill_price numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_order public.spot_orders;
  v_settings record;
  v_fee_rate numeric;
  v_exec_price numeric;
  v_exec_total numeric;
  v_fee numeric;
  v_trade public.spot_trades;
  v_entry_id text;
BEGIN
  v_email := public.assert_user_active(v_uid);

  SELECT * INTO v_order
  FROM public.spot_orders
  WHERE id = p_order_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR v_order.status <> 'open' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_settings FROM public.system_settings WHERE id = 1;
  IF FOUND AND v_order.symbol = ANY(v_settings.paused_pairs) THEN
    RAISE EXCEPTION '% trading is currently paused', v_order.symbol;
  END IF;

  v_fee_rate := COALESCE(v_settings.spot_maker_fee, 0.001);
  v_exec_price := COALESCE(NULLIF(v_order.price, 0), p_fill_price);
  v_exec_total := v_order.amount * v_exec_price;
  v_fee := v_exec_total * v_fee_rate;

  IF v_order.side = 'buy' THEN
    UPDATE public.wallets
    SET
      locked = GREATEST(locked - v_order.total, 0),
      balance = balance + GREATEST(v_order.total - v_exec_total, 0)
    WHERE user_id = v_uid AND asset = v_order.quote AND wallet_type = 'spot';

    INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
    VALUES (v_uid, v_order.base, 'spot', v_order.amount * (1 - v_fee_rate), 0)
    ON CONFLICT (user_id, asset, wallet_type)
    DO UPDATE SET balance = public.wallets.balance + EXCLUDED.balance;
  ELSE
    UPDATE public.wallets
    SET locked = GREATEST(locked - v_order.amount, 0)
    WHERE user_id = v_uid AND asset = v_order.base AND wallet_type = 'spot';

    INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
    VALUES (v_uid, v_order.quote, 'spot', v_exec_total * (1 - v_fee_rate), 0)
    ON CONFLICT (user_id, asset, wallet_type)
    DO UPDATE SET balance = public.wallets.balance + EXCLUDED.balance;
  END IF;

  UPDATE public.spot_orders
  SET status = 'filled', filled = amount, updated_at = now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  INSERT INTO public.spot_trades (
    user_id, order_id, symbol, base, side, price, amount, total, fee
  ) VALUES (
    v_uid, v_order.id, v_order.symbol, v_order.base, v_order.side, v_exec_price, v_order.amount, v_exec_total, v_fee
  )
  RETURNING * INTO v_trade;

  IF v_fee > 0 THEN
    v_entry_id := 'LED-SPT-' || substr(REPLACE(v_trade.id::text, '-', ''), 1, 12);
    PERFORM public.insert_ledger_row(
      v_entry_id, v_uid, v_email, 'user_liability', 'spot_trade_fee', v_order.symbol, v_fee, 0,
      jsonb_build_object('orderId', v_order.id, 'tradeId', v_trade.id, 'side', v_order.side)
    );
    PERFORM public.insert_ledger_row(
      v_entry_id, v_uid, v_email, 'fee_revenue', 'spot_trade_fee', v_order.symbol, 0, v_fee,
      jsonb_build_object('orderId', v_order.id, 'tradeId', v_trade.id, 'side', v_order.side)
    );
  END IF;

  RETURN jsonb_build_object('order', to_jsonb(v_order), 'trade', to_jsonb(v_trade));
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_spot_order(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_admin();
  v_order public.spot_orders;
  v_rem_amount numeric;
  v_rem_total numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_order
  FROM public.spot_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF v_order.user_id <> v_uid AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT v_is_admin THEN
    PERFORM public.assert_user_active(v_uid);
  END IF;
  IF v_order.status <> 'open' THEN
    RETURN;
  END IF;

  v_rem_amount := GREATEST(v_order.amount - v_order.filled, 0);
  v_rem_total := v_rem_amount * v_order.price;

  IF v_order.side = 'buy' THEN
    UPDATE public.wallets
    SET
      locked = GREATEST(locked - v_rem_total, 0),
      balance = balance + v_rem_total
    WHERE user_id = v_order.user_id AND asset = v_order.quote AND wallet_type = 'spot';
  ELSE
    UPDATE public.wallets
    SET
      locked = GREATEST(locked - v_rem_amount, 0),
      balance = balance + v_rem_amount
    WHERE user_id = v_order.user_id AND asset = v_order.base AND wallet_type = 'spot';
  END IF;

  UPDATE public.spot_orders
  SET status = 'canceled', updated_at = now()
  WHERE id = v_order.id;
END;
$$;

-- ─── 8. Futures & Copy Trading RPCs ───
CREATE OR REPLACE FUNCTION public.open_futures_position(
  p_symbol text,
  p_base text,
  p_side text,
  p_margin_mode text,
  p_leverage int,
  p_margin numeric,
  p_entry_price numeric
)
RETURNS public.futures_positions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_settings record;
  v_fee_rate numeric;
  v_size numeric;
  v_qty numeric;
  v_open_fee numeric;
  v_wallet record;
  v_pos public.futures_positions;
  v_entry_id text;
BEGIN
  IF p_margin IS NULL OR p_margin <= 0 THEN
    RAISE EXCEPTION 'Margin must be greater than 0';
  END IF;
  IF p_leverage < 1 OR p_leverage > 125 THEN
    RAISE EXCEPTION 'Invalid leverage';
  END IF;
  IF p_entry_price IS NULL OR p_entry_price <= 0 THEN
    RAISE EXCEPTION 'Invalid entry price';
  END IF;

  v_email := public.assert_user_active(v_uid);

  SELECT * INTO v_settings FROM public.system_settings WHERE id = 1;
  IF FOUND AND p_symbol = ANY(v_settings.paused_pairs) THEN
    RAISE EXCEPTION '% trading is currently paused', p_symbol;
  END IF;

  v_fee_rate := COALESCE(v_settings.futures_taker_fee, 0.0005);
  v_size := p_margin * p_leverage;
  v_qty := v_size / p_entry_price;
  v_open_fee := v_size * v_fee_rate;

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = v_uid AND asset = 'USDT' AND wallet_type = 'futures'
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.balance < (p_margin + v_open_fee) THEN
    RAISE EXCEPTION 'Insufficient available margin (including opening fee)';
  END IF;

  UPDATE public.wallets
  SET
    balance = balance - (p_margin + v_open_fee),
    locked = locked + p_margin
  WHERE id = v_wallet.id;

  INSERT INTO public.futures_positions (
    user_id, symbol, base, side, margin_mode, leverage, margin, size, qty, entry_price, tp, sl, status
  ) VALUES (
    v_uid, p_symbol, p_base, p_side, p_margin_mode, p_leverage, p_margin, v_size, v_qty, p_entry_price, 0, 0, 'open'
  )
  RETURNING * INTO v_pos;

  IF v_open_fee > 0 THEN
    v_entry_id := 'LED-FOP-' || substr(REPLACE(v_pos.id::text, '-', ''), 1, 12);
    PERFORM public.insert_ledger_row(
      v_entry_id, v_uid, v_email, 'user_liability', 'futures_fee', p_symbol, v_open_fee, 0,
      jsonb_build_object('positionId', v_pos.id, 'action', 'open', 'side', p_side)
    );
    PERFORM public.insert_ledger_row(
      v_entry_id, v_uid, v_email, 'fee_revenue', 'futures_fee', p_symbol, 0, v_open_fee,
      jsonb_build_object('positionId', v_pos.id, 'action', 'open', 'side', p_side)
    );
  END IF;

  RETURN v_pos;
END;
$$;

CREATE OR REPLACE FUNCTION public.close_futures_position(
  p_position_id uuid,
  p_mark_price numeric,
  p_is_liquidation boolean DEFAULT false
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_pos public.futures_positions;
  v_settings record;
  v_fee_rate numeric;
  v_dir int;
  v_pnl numeric;
  v_close_fee numeric;
  v_settlement numeric;
  v_liq_residual numeric;
  v_entry_id text;
BEGIN
  v_email := public.assert_user_active(v_uid);

  SELECT * INTO v_pos
  FROM public.futures_positions
  WHERE id = p_position_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR v_pos.status <> 'open' THEN
    RAISE EXCEPTION 'Open position not found';
  END IF;

  SELECT * INTO v_settings FROM public.system_settings WHERE id = 1;
  v_fee_rate := COALESCE(v_settings.futures_taker_fee, 0.0005);

  v_dir := CASE WHEN v_pos.side = 'long' THEN 1 ELSE -1 END;
  v_pnl := (p_mark_price - v_pos.entry_price) * v_pos.qty * v_dir;
  v_close_fee := v_pos.size * v_fee_rate;

  IF p_is_liquidation THEN
    v_settlement := 0;
    v_liq_residual := GREATEST(v_pos.margin + v_pnl, 0);
  ELSE
    v_settlement := GREATEST(v_pos.margin + v_pnl - v_close_fee, 0);
    v_liq_residual := 0;
  END IF;

  UPDATE public.wallets
  SET
    locked = GREATEST(locked - v_pos.margin, 0),
    balance = balance + v_settlement
  WHERE user_id = v_uid AND asset = 'USDT' AND wallet_type = 'futures';

  UPDATE public.futures_positions
  SET status = 'closed', closed_pnl = v_pnl, closed_at = now()
  WHERE id = v_pos.id;

  v_entry_id := 'LED-FCL-' || substr(REPLACE(v_pos.id::text, '-', ''), 1, 12);

  IF p_is_liquidation THEN
    IF v_pos.margin > 0 THEN
      PERFORM public.insert_ledger_row(
        v_entry_id, v_uid, v_email, 'user_liability', 'liquidation', v_pos.symbol, v_pos.margin, 0,
        jsonb_build_object('positionId', v_pos.id, 'pnl', v_pnl)
      );
      PERFORM public.insert_ledger_row(
        v_entry_id, v_uid, v_email, 'insurance_fund', 'liquidation', v_pos.symbol, 0, v_pos.margin,
        jsonb_build_object('positionId', v_pos.id, 'residual', v_liq_residual)
      );
    END IF;
  ELSE
    IF v_close_fee > 0 THEN
      PERFORM public.insert_ledger_row(
        v_entry_id, v_uid, v_email, 'user_liability', 'futures_fee', v_pos.symbol, v_close_fee, 0,
        jsonb_build_object('positionId', v_pos.id, 'action', 'close')
      );
      PERFORM public.insert_ledger_row(
        v_entry_id, v_uid, v_email, 'fee_revenue', 'futures_fee', v_pos.symbol, 0, v_close_fee,
        jsonb_build_object('positionId', v_pos.id, 'action', 'close')
      );
    END IF;
  END IF;

  RETURN v_pnl;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_copy_trade(
  p_trader_id text,
  p_trader_name text,
  p_amount numeric,
  p_stop_loss_pct numeric
)
RETURNS public.copy_trades
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_wallet record;
  v_copy public.copy_trades;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;
  PERFORM public.assert_user_active(v_uid);

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = v_uid AND asset = 'USDT' AND wallet_type = 'futures'
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.balance < p_amount THEN
    RAISE EXCEPTION 'Insufficient available margin';
  END IF;

  UPDATE public.wallets
  SET
    balance = balance - p_amount,
    locked = locked + p_amount
  WHERE id = v_wallet.id;

  INSERT INTO public.copy_trades (user_id, trader_id, trader_name, amount, stop_loss_pct, pnl, status)
  VALUES (v_uid, p_trader_id, p_trader_name, p_amount, p_stop_loss_pct, 0, 'active')
  RETURNING * INTO v_copy;

  RETURN v_copy;
END;
$$;

CREATE OR REPLACE FUNCTION public.stop_copy_trade(p_copy_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_copy public.copy_trades;
  v_refund numeric;
BEGIN
  PERFORM public.assert_user_active(v_uid);

  SELECT * INTO v_copy
  FROM public.copy_trades
  WHERE id = p_copy_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR v_copy.status <> 'active' THEN
    RETURN;
  END IF;

  v_refund := GREATEST(v_copy.amount + v_copy.pnl, 0);

  UPDATE public.wallets
  SET
    locked = GREATEST(locked - v_copy.amount, 0),
    balance = balance + v_refund
  WHERE user_id = v_uid AND asset = 'USDT' AND wallet_type = 'futures';

  UPDATE public.copy_trades
  SET status = 'stopped'
  WHERE id = v_copy.id;
END;
$$;

-- ─── 9. Admin Atomic RPCs ───
CREATE OR REPLACE FUNCTION public.admin_adjust_balance(
  p_target_user_id uuid,
  p_wallet_type text,
  p_asset text,
  p_delta numeric,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_wallet record;
  v_new_balance numeric;
  v_email text;
  v_entry_id text;
  v_credit numeric;
  v_debit numeric;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;
  IF p_delta IS NULL OR p_delta = 0 THEN
    RAISE EXCEPTION 'Delta cannot be zero';
  END IF;
  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
    RAISE EXCEPTION 'Audit reason is required';
  END IF;

  SELECT email INTO v_email FROM public.profiles WHERE id = p_target_user_id;

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = p_target_user_id AND asset = p_asset AND wallet_type = p_wallet_type
  FOR UPDATE;

  IF NOT FOUND THEN
    IF p_delta < 0 THEN
      RAISE EXCEPTION 'Resulting balance cannot be negative';
    END IF;
    INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
    VALUES (p_target_user_id, p_asset, p_wallet_type, p_delta, 0);
  ELSE
    v_new_balance := v_wallet.balance + p_delta;
    IF v_new_balance < 0 THEN
      RAISE EXCEPTION 'Resulting balance cannot be negative';
    END IF;
    UPDATE public.wallets SET balance = v_new_balance WHERE id = v_wallet.id;
  END IF;

  v_entry_id := 'LED-ADJ-' || substr(md5(gen_random_uuid()::text), 1, 12);
  v_credit := CASE WHEN p_delta >= 0 THEN p_delta ELSE 0 END;
  v_debit := CASE WHEN p_delta < 0 THEN ABS(p_delta) ELSE 0 END;

  PERFORM public.insert_ledger_row(
    v_entry_id, p_target_user_id, v_email, 'user_liability', 'manual_adjustment', p_asset, v_debit, v_credit,
    jsonb_build_object('walletType', p_wallet_type, 'asset', p_asset, 'reason', p_reason)
  );
  PERFORM public.insert_ledger_row(
    v_entry_id, p_target_user_id, v_email, 'hot_wallet', 'manual_adjustment', p_asset, v_credit, v_debit,
    jsonb_build_object('walletType', p_wallet_type, 'asset', p_asset, 'reason', p_reason)
  );

  INSERT INTO public.admin_actions (admin_id, target_user_id, action, reason, amount, metadata)
  VALUES (
    v_admin_id,
    p_target_user_id,
    CASE WHEN p_delta >= 0 THEN 'credit' ELSE 'debit' END,
    p_reason,
    ABS(p_delta),
    jsonb_build_object('walletType', p_wallet_type, 'asset', p_asset)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_approve_withdrawal(
  p_tx_id uuid,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_tx public.transactions;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  SELECT * INTO v_tx FROM public.transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found';
  END IF;
  IF v_tx.status <> 'pending' THEN
    RAISE EXCEPTION 'Transaction is not pending';
  END IF;

  UPDATE public.transactions SET status = 'completed' WHERE id = v_tx.id;

  INSERT INTO public.admin_actions (admin_id, target_user_id, action, reason, amount, metadata)
  VALUES (v_admin_id, v_tx.user_id, 'withdrawal_approve', p_reason, v_tx.amount, jsonb_build_object('txId', v_tx.id));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_withdrawal(
  p_tx_id uuid,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_tx public.transactions;
  v_email text;
  v_refund numeric;
  v_entry_id text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  SELECT * INTO v_tx FROM public.transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found';
  END IF;
  IF v_tx.status <> 'pending' THEN
    RAISE EXCEPTION 'Transaction is not pending';
  END IF;

  SELECT email INTO v_email FROM public.profiles WHERE id = v_tx.user_id;
  v_refund := v_tx.amount + v_tx.fee;

  INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
  VALUES (v_tx.user_id, v_tx.asset, 'funding', v_refund, 0)
  ON CONFLICT (user_id, asset, wallet_type)
  DO UPDATE SET balance = public.wallets.balance + EXCLUDED.balance;

  UPDATE public.transactions SET status = 'rejected' WHERE id = v_tx.id;

  -- Reverse withdrawal ledger entries
  v_entry_id := 'LED-WDR-REV-' || substr(REPLACE(v_tx.id::text, '-', ''), 1, 8);
  PERFORM public.insert_ledger_row(
    v_entry_id, v_tx.user_id, v_email, 'hot_wallet', 'withdrawal', v_tx.asset, v_tx.amount, 0,
    jsonb_build_object('txId', v_tx.id, 'reversed', true, 'reason', p_reason)
  );
  IF v_tx.fee > 0 THEN
    PERFORM public.insert_ledger_row(
      v_entry_id, v_tx.user_id, v_email, 'withdrawal_fee', 'withdrawal_fee', v_tx.asset, v_tx.fee, 0,
      jsonb_build_object('txId', v_tx.id, 'reversed', true)
    );
  END IF;
  PERFORM public.insert_ledger_row(
    v_entry_id, v_tx.user_id, v_email, 'user_liability', 'withdrawal', v_tx.asset, 0, v_refund,
    jsonb_build_object('txId', v_tx.id, 'reversed', true, 'reason', p_reason)
  );

  INSERT INTO public.admin_actions (admin_id, target_user_id, action, reason, amount, metadata)
  VALUES (v_admin_id, v_tx.user_id, 'withdrawal_reject', p_reason, v_tx.amount, jsonb_build_object('txId', v_tx.id));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_force_cancel_order(
  p_order_id uuid,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_order public.spot_orders;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  SELECT * INTO v_order FROM public.spot_orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  PERFORM public.cancel_spot_order(p_order_id);

  INSERT INTO public.admin_actions (admin_id, target_user_id, action, reason, amount, metadata)
  VALUES (v_admin_id, v_order.user_id, 'force_cancel_order', p_reason, NULL, jsonb_build_object('orderId', p_order_id));
END;
$$;

-- ─── 10. Lock down internal helpers & grant RPC execute to authenticated only ───
REVOKE ALL ON FUNCTION public.insert_ledger_row(text, uuid, text, text, text, text, numeric, numeric, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assert_user_active(uuid) FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.record_deposit(text, text, numeric, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.request_withdrawal(text, text, numeric, text, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.transfer_wallet(text, text, text, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.place_spot_order(text, text, text, text, text, numeric, numeric, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.fill_spot_order(uuid, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cancel_spot_order(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.open_futures_position(text, text, text, text, int, numeric, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.close_futures_position(uuid, numeric, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.start_copy_trade(text, text, numeric, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.stop_copy_trade(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_adjust_balance(uuid, text, text, numeric, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_approve_withdrawal(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_reject_withdrawal(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_force_cancel_order(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_deposit(text, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(text, text, numeric, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_wallet(text, text, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.place_spot_order(text, text, text, text, text, numeric, numeric, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fill_spot_order(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_spot_order(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.open_futures_position(text, text, text, text, int, numeric, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_futures_position(uuid, numeric, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_copy_trade(text, text, numeric, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stop_copy_trade(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_balance(uuid, text, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approve_withdrawal(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_withdrawal(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_force_cancel_order(uuid, text) TO authenticated;
