/*
# Phase 4: User Profiles, Multi-Wallet, and Transaction History

## Overview
Adds authentication-backed infrastructure for the NovaX exchange: user profiles
with KYC verification status and 2FA enrollment, a multi-wallet system
(Funding / Spot / Futures) per-user per-asset, and a transaction history table
recording deposits and withdrawals with their network and status.

## 1. New Tables

### profiles
- `id` (uuid, PK, references auth.users) — one row per user, id matches auth uid.
- `email` (text) — denormalized for quick display.
- `display_name` (text) — user-chosen display name.
- `kyc_status` (text, default 'unverified') — one of: unverified, pending, verified.
- `kyc_tier` (int, default 0) — verification tier level (0=none, 1=basic, 2=full).
- `two_factor_enabled` (boolean, default false) — whether 2FA (Google Auth) is set up.
- `two_factor_secret` (text, nullable) — mock TOTP secret (stored for demo UI only).
- `country` (text, nullable) — user country for KYC.
- `created_at` (timestamptz, default now()).
- `updated_at` (timestamptz, default now()).

### wallets
- `id` (uuid, PK).
- `user_id` (uuid, references auth.users, NOT NULL, defaults to auth.uid()).
- `asset` (text, NOT NULL) — ticker symbol e.g. 'USDT', 'BTC', 'ETH'.
- `wallet_type` (text, NOT NULL) — one of: 'funding', 'spot', 'futures'.
- `balance` (numeric, default 0) — available balance of this asset in this wallet.
- `locked` (numeric, default 0) — locked/held balance (open orders, margin).
- `created_at` (timestamptz, default now()).
- Unique constraint on (user_id, asset, wallet_type).

### transactions
- `id` (uuid, PK).
- `user_id` (uuid, references auth.users, NOT NULL, defaults to auth.uid()).
- `asset` (text, NOT NULL) — which coin.
- `type` (text, NOT NULL) — 'deposit' or 'withdraw'.
- `network` (text, NOT NULL) — e.g. 'TRC20', 'ERC20', 'BEP20', 'SOL'.
- `amount` (numeric, NOT NULL) — amount of the asset.
- `fee` (numeric, default 0) — network fee.
- `address` (text, nullable) — destination/source address.
- `status` (text, default 'pending') — 'pending', 'completed', 'failed'.
- `tx_hash` (text, nullable) — mock transaction hash.
- `created_at` (timestamptz, default now()).

## 2. Security — Row Level Security

All three tables have RLS enabled with owner-scoped policies:
- profiles: user can read/update only their own profile row.
- wallets: user can read/insert/update/delete only their own wallet rows.
- transactions: user can read/insert only their own transaction rows.

All policies use `auth.uid()` for ownership checks. Grants are scoped to
`authenticated` only (the app requires sign-in). `service_role` is granted
on wallets and transactions for potential edge-function use.

## 3. Notes
- `user_id` columns default to `auth.uid()` so frontend inserts that omit
  user_id still satisfy RLS WITH CHECK.
- profiles.id defaults to auth.uid() and references auth.users — one row per user.
- KYC secret is stored in plaintext for demo purposes only; in production this
  would never be stored client-readable.
- No seed data — wallets are created on first sign-up via the frontend.
*/

-- ─── profiles ───
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  display_name text,
  kyc_status text NOT NULL DEFAULT 'unverified',
  kyc_tier int NOT NULL DEFAULT 0,
  two_factor_enabled boolean NOT NULL DEFAULT false,
  two_factor_secret text,
  country text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE ON profiles TO authenticated;

DROP POLICY IF EXISTS "profiles_select_own" ON profiles;
CREATE POLICY "profiles_select_own"
ON profiles FOR SELECT TO authenticated
USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON profiles;
CREATE POLICY "profiles_update_own"
ON profiles FOR UPDATE TO authenticated
USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- ─── wallets ───
CREATE TABLE IF NOT EXISTS wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  asset text NOT NULL,
  wallet_type text NOT NULL CHECK (wallet_type IN ('funding', 'spot', 'futures')),
  balance numeric NOT NULL DEFAULT 0,
  locked numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, asset, wallet_type)
);

ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON wallets TO authenticated;
GRANT SELECT, INSERT, UPDATE ON wallets TO service_role;

DROP POLICY IF EXISTS "wallets_select_own" ON wallets;
CREATE POLICY "wallets_select_own"
ON wallets FOR SELECT TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "wallets_insert_own" ON wallets;
CREATE POLICY "wallets_insert_own"
ON wallets FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "wallets_update_own" ON wallets;
CREATE POLICY "wallets_update_own"
ON wallets FOR UPDATE TO authenticated
USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "wallets_delete_own" ON wallets;
CREATE POLICY "wallets_delete_own"
ON wallets FOR DELETE TO authenticated
USING (auth.uid() = user_id);

-- ─── transactions ───
CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  asset text NOT NULL,
  type text NOT NULL CHECK (type IN ('deposit', 'withdraw')),
  network text NOT NULL,
  amount numeric NOT NULL,
  fee numeric NOT NULL DEFAULT 0,
  address text,
  status text NOT NULL DEFAULT 'pending',
  tx_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON transactions TO service_role;

DROP POLICY IF EXISTS "tx_select_own" ON transactions;
CREATE POLICY "tx_select_own"
ON transactions FOR SELECT TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "tx_insert_own" ON transactions;
CREATE POLICY "tx_insert_own"
ON transactions FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

-- Index for common queries
CREATE INDEX IF NOT EXISTS idx_wallets_user ON wallets(user_id);
CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_tx_created ON transactions(created_at DESC);
