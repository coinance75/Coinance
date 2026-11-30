/*
# Phase 6A: Admin Role, Audit Log, and Admin Access Policies

## Overview
Adds super-admin support to NovaX: a `role` column on profiles to distinguish
regular users from admins, a `frozen` flag to freeze/unfreeze accounts, an
`admin_actions` audit-log table that records every privileged operation (KYC
review, freeze, manual balance adjustment, withdrawal approval/rejection), and
RLS policies that allow admin-role users to read and manage all user data.

## 1. Modified Tables

### profiles
- `role` (text, NOT NULL, default 'user') — 'user' | 'admin'. Admins can see
  and manage all platform data.
- `frozen` (boolean, NOT NULL, default false) — when true, the account is
  frozen (cannot trade / withdraw). Set by admins.

## 2. New Tables

### admin_actions
- `id` (uuid, PK)
- `admin_id` (uuid, NOT NULL, FK to auth.users) — the admin who performed the action.
- `target_user_id` (uuid, nullable, FK to auth.users) — the user affected (null for platform-wide actions).
- `action` (text, NOT NULL) — e.g. 'kyc_approve', 'kyc_reject', 'freeze', 'unfreeze', 'credit', 'debit', 'withdrawal_approve', 'withdrawal_reject'.
- `reason` (text, NOT NULL) — mandatory audit reason entered by the admin.
- `amount` (numeric, nullable) — amount for credit/debit actions.
- `metadata` (jsonb, nullable) — additional context (e.g. transaction id, wallet id).
- `created_at` (timestamptz, default now()).

## 3. Security

### is_admin() helper function
A SECURITY DEFINER function that checks whether the current user's profile has
role = 'admin'. Used in RLS policies so admin access is determined by the
database, not the client. REVOKE EXECUTE from PUBLIC/anon, GRANT to
authenticated only.

### Admin-scoped RLS policies
The following tables get additional admin-access policies (alongside existing
owner-scoped ones):
- profiles: admins can SELECT all profiles, UPDATE role/frozen/kyc_status on any.
- wallets: admins can SELECT and UPDATE all wallets (for manual credit/debit).
- transactions: admins can SELECT all transactions and UPDATE status (approve/reject).
- spot_orders, spot_trades, futures_positions, copy_trades: admins can SELECT all rows.
- admin_actions: admins can SELECT all actions and INSERT their own audit rows.

### admin_actions RLS
- SELECT: admins can read all audit log entries.
- INSERT: any authenticated user can insert, but only for their own admin_id
  (WITH CHECK enforces admin_id = auth.uid()). The is_admin() check is not
  enforced at INSERT — the application layer ensures only admin actions are logged.

## 4. Notes
- The `role` column is stored in `profiles` (not auth.users metadata) so it is
  readable via the Data API with proper RLS.
- `frozen` defaults to false; existing users are unaffected.
- The migration is idempotent: all CREATE POLICY statements drop-if-exists first.
- No seed data — admin role is assigned manually via SQL or the app.
*/

-- ─── Add role and frozen columns to profiles ───
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'profiles' AND column_name = 'role'
  ) THEN
    ALTER TABLE profiles ADD COLUMN role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'));
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'profiles' AND column_name = 'frozen'
  ) THEN
    ALTER TABLE profiles ADD COLUMN frozen boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- ─── admin_actions table ───
CREATE TABLE IF NOT EXISTS admin_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  reason text NOT NULL,
  amount numeric,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE admin_actions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON admin_actions TO authenticated;
GRANT SELECT, INSERT ON admin_actions TO service_role;

CREATE INDEX IF NOT EXISTS idx_admin_actions_admin ON admin_actions(admin_id);
CREATE INDEX IF NOT EXISTS idx_admin_actions_target ON admin_actions(target_user_id);
CREATE INDEX IF NOT EXISTS idx_admin_actions_created ON admin_actions(created_at DESC);

-- ─── is_admin() helper function ───
CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

REVOKE EXECUTE ON FUNCTION is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;

-- ─── Admin policies on profiles ───
-- Admins can read all profiles
DROP POLICY IF EXISTS "profiles_select_admin" ON profiles;
CREATE POLICY "profiles_select_admin"
ON profiles FOR SELECT TO authenticated
USING (is_admin() OR auth.uid() = id);

-- Admins can update any profile (KYC, frozen, role)
DROP POLICY IF EXISTS "profiles_update_admin" ON profiles;
CREATE POLICY "profiles_update_admin"
ON profiles FOR UPDATE TO authenticated
USING (is_admin() OR auth.uid() = id)
WITH CHECK (is_admin() OR auth.uid() = id);

-- ─── Admin policies on wallets ───
DROP POLICY IF EXISTS "wallets_select_admin" ON wallets;
CREATE POLICY "wallets_select_admin"
ON wallets FOR SELECT TO authenticated
USING (is_admin() OR auth.uid() = user_id);

DROP POLICY IF EXISTS "wallets_update_admin" ON wallets;
CREATE POLICY "wallets_update_admin"
ON wallets FOR UPDATE TO authenticated
USING (is_admin() OR auth.uid() = user_id)
WITH CHECK (is_admin() OR auth.uid() = user_id);

-- ─── Admin policies on transactions ───
-- Admins can read all transactions
DROP POLICY IF EXISTS "tx_select_admin" ON transactions;
CREATE POLICY "tx_select_admin"
ON transactions FOR SELECT TO authenticated
USING (is_admin() OR auth.uid() = user_id);

-- Admins can update transaction status (approve/reject withdrawals)
DROP POLICY IF EXISTS "tx_update_admin" ON transactions;
CREATE POLICY "tx_update_admin"
ON transactions FOR UPDATE TO authenticated
USING (is_admin())
WITH CHECK (is_admin());

-- Grant UPDATE on transactions to authenticated (needed for admin update path)
GRANT UPDATE ON transactions TO authenticated;

-- ─── Admin SELECT policies on trading tables ───
DROP POLICY IF EXISTS "spot_orders_select_admin" ON spot_orders;
CREATE POLICY "spot_orders_select_admin"
ON spot_orders FOR SELECT TO authenticated
USING (is_admin() OR auth.uid() = user_id);

DROP POLICY IF EXISTS "spot_trades_select_admin" ON spot_trades;
CREATE POLICY "spot_trades_select_admin"
ON spot_trades FOR SELECT TO authenticated
USING (is_admin() OR auth.uid() = user_id);

DROP POLICY IF EXISTS "fut_pos_select_admin" ON futures_positions;
CREATE POLICY "fut_pos_select_admin"
ON futures_positions FOR SELECT TO authenticated
USING (is_admin() OR auth.uid() = user_id);

DROP POLICY IF EXISTS "copy_trades_select_admin" ON copy_trades;
CREATE POLICY "copy_trades_select_admin"
ON copy_trades FOR SELECT TO authenticated
USING (is_admin() OR auth.uid() = user_id);

-- ─── admin_actions policies ───
DROP POLICY IF EXISTS "admin_actions_select_admin" ON admin_actions;
CREATE POLICY "admin_actions_select_admin"
ON admin_actions FOR SELECT TO authenticated
USING (is_admin());

DROP POLICY IF EXISTS "admin_actions_insert_own" ON admin_actions;
CREATE POLICY "admin_actions_insert_own"
ON admin_actions FOR INSERT TO authenticated
WITH CHECK (admin_id = auth.uid());

-- ─── Enable realtime on admin_actions ───
ALTER TABLE admin_actions REPLICA IDENTITY FULL;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public' AND tablename = 'admin_actions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_actions;
  END IF;
END $$;
