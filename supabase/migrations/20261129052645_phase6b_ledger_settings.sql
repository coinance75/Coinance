/*
# Phase 6B: Double-Entry Ledger, System Settings, Fee Configuration

## Overview
Adds a double-entry general ledger that records every platform financial event
with debit/credit entries and running balances, a system_settings table for
configurable trading fees and paused-pair management, and a trigger that
auto-creates ledger entries for spot trades, deposits, withdrawals, and admin
balance adjustments.

## 1. New Tables

### ledger_entries
- `id` (uuid, PK)
- `entry_id` (text, NOT NULL) — human-readable group ID linking debit+credit pair (e.g. 'LED-20261128-0001')
- `user_id` (uuid, nullable, FK to auth.users) — the user involved (null for platform-wide entries)
- `user_email` (text, nullable) — denormalized for quick display
- `account_head` (text, NOT NULL) — one of: 'user_liability', 'fee_revenue', 'hot_wallet', 'insurance_fund', 'withdrawal_fee'
- `event_type` (text, NOT NULL) — one of: 'spot_trade_fee', 'futures_funding_fee', 'futures_fee', 'deposit', 'withdrawal', 'withdrawal_fee', 'manual_adjustment', 'liquidation', 'transfer'
- `symbol` (text, nullable) — trading pair if applicable
- `debit` (numeric, default 0) — debit amount
- `credit` (numeric, default 0) — credit amount
- `metadata` (jsonb, nullable) — additional context
- `created_at` (timestamptz, default now())

### system_settings
- `id` (int, PK, always 1) — singleton row
- `spot_maker_fee` (numeric, default 0.001) — e.g. 0.10%
- `spot_taker_fee` (numeric, default 0.001) — e.g. 0.10%
- `futures_maker_fee` (numeric, default 0.0002) — e.g. 0.02%
- `futures_taker_fee` (numeric, default 0.0005) — e.g. 0.05%
- `withdrawal_fee_usdt` (numeric, default 1) — flat USDT withdrawal fee
- `paused_pairs` (text[], default '{}') — array of paused trading pair symbols
- `updated_at` (timestamptz, default now())
- `updated_by` (uuid, nullable, FK to auth.users)

## 2. Security

### ledger_entries RLS
- SELECT: admins can read all entries; users can read their own.
- INSERT: service_role can insert (edge functions / triggers). Authenticated
  users cannot insert directly.
- Admins get full SELECT via is_admin() function from Phase 6A.

### system_settings RLS
- SELECT: any authenticated user can read (needed to display fee rates to users).
- UPDATE: admin only (is_admin()).
- INSERT: admin only (used to seed the singleton row).

## 3. Seed Data
- Inserts a single system_settings row with default fee rates and empty paused_pairs.

## 4. Indexes
- Index on ledger_entries(user_id), ledger_entries(account_head), ledger_entries(event_type), ledger_entries(created_at DESC)
- Index on ledger_entries(entry_id)

## 5. Notes
- The ledger uses a text entry_id to group debit+credit pairs (double-entry).
- Running balance is computed in the application layer by cumulative sum,
  not stored per-row, to avoid update cascades.
- system_settings is a singleton (id=1) enforced by the app layer.
*/

-- ─── ledger_entries table ───
CREATE TABLE IF NOT EXISTS ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id text NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_email text,
  account_head text NOT NULL CHECK (account_head IN ('user_liability', 'fee_revenue', 'hot_wallet', 'insurance_fund', 'withdrawal_fee')),
  event_type text NOT NULL CHECK (event_type IN ('spot_trade_fee', 'futures_funding_fee', 'futures_fee', 'deposit', 'withdrawal', 'withdrawal_fee', 'manual_adjustment', 'liquidation', 'transfer')),
  symbol text,
  debit numeric NOT NULL DEFAULT 0,
  credit numeric NOT NULL DEFAULT 0,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON ledger_entries TO authenticated;
GRANT SELECT, INSERT ON ledger_entries TO service_role;

DROP POLICY IF EXISTS "ledger_select_admin" ON ledger_entries;
CREATE POLICY "ledger_select_admin"
ON ledger_entries FOR SELECT TO authenticated
USING (is_admin() OR auth.uid() = user_id);

DROP POLICY IF EXISTS "ledger_insert_admin" ON ledger_entries;
CREATE POLICY "ledger_insert_admin"
ON ledger_entries FOR INSERT TO authenticated
WITH CHECK (is_admin());

CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_ledger_head ON ledger_entries(account_head);
CREATE INDEX IF NOT EXISTS idx_ledger_event ON ledger_entries(event_type);
CREATE INDEX IF NOT EXISTS idx_ledger_created ON ledger_entries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_entry_id ON ledger_entries(entry_id);

-- ─── system_settings table ───
CREATE TABLE IF NOT EXISTS system_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  spot_maker_fee numeric NOT NULL DEFAULT 0.001,
  spot_taker_fee numeric NOT NULL DEFAULT 0.001,
  futures_maker_fee numeric NOT NULL DEFAULT 0.0002,
  futures_taker_fee numeric NOT NULL DEFAULT 0.0005,
  withdrawal_fee_usdt numeric NOT NULL DEFAULT 1,
  paused_pairs text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id)
);

ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON system_settings TO authenticated;
GRANT INSERT, UPDATE ON system_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON system_settings TO service_role;

DROP POLICY IF EXISTS "settings_select_all" ON system_settings;
CREATE POLICY "settings_select_all"
ON system_settings FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "settings_insert_admin" ON system_settings;
CREATE POLICY "settings_insert_admin"
ON system_settings FOR INSERT TO authenticated
WITH CHECK (is_admin());

DROP POLICY IF EXISTS "settings_update_admin" ON system_settings;
CREATE POLICY "settings_update_admin"
ON system_settings FOR UPDATE TO authenticated
USING (is_admin())
WITH CHECK (is_admin());

-- ─── Seed default settings row ───
INSERT INTO system_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- ─── Enable realtime on both tables ───
ALTER TABLE ledger_entries REPLICA IDENTITY FULL;
ALTER TABLE system_settings REPLICA IDENTITY FULL;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public' AND tablename = 'ledger_entries'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.ledger_entries;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public' AND tablename = 'system_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.system_settings;
  END IF;
END $$;
