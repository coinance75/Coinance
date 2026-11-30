/*
# Phase 5: Spot Orders, Trades, Futures Positions, Copy Trades — persistence

## Overview
Adds four new tables to persist all trading activity so it survives page reloads:
spot orders and their fills, futures positions (with TP/SL), and active copy-trade
subscriptions. Also extends the existing transactions table to record internal
transfers alongside deposits and withdrawals.

## 1. New Tables

### spot_orders
- `id` (uuid, PK)
- `user_id` (uuid, NOT NULL, DEFAULT auth.uid(), FK to auth.users)
- `symbol` (text) — e.g. 'BTCUSDT'
- `base` (text) — e.g. 'BTC'
- `quote` (text) — e.g. 'USDT'
- `side` (text) — 'buy' | 'sell'
- `type` (text) — 'limit' | 'market' | 'stop-limit'
- `price` (numeric)
- `stop_price` (numeric, nullable)
- `amount` (numeric) — total order quantity
- `filled` (numeric) — filled quantity
- `total` (numeric) — price * amount
- `status` (text) — 'open' | 'filled' | 'canceled' | 'partial'
- `created_at` (timestamptz)
- `updated_at` (timestamptz)

### spot_trades
- `id` (uuid, PK)
- `user_id` (uuid, NOT NULL, DEFAULT auth.uid(), FK to auth.users)
- `order_id` (uuid, nullable)
- `symbol` (text)
- `base` (text)
- `side` (text)
- `price` (numeric)
- `amount` (numeric)
- `total` (numeric)
- `fee` (numeric)
- `created_at` (timestamptz)

### futures_positions
- `id` (uuid, PK)
- `user_id` (uuid, NOT NULL, DEFAULT auth.uid(), FK to auth.users)
- `symbol` (text)
- `base` (text)
- `side` (text) — 'long' | 'short'
- `margin_mode` (text) — 'cross' | 'isolated'
- `leverage` (int)
- `margin` (numeric)
- `size` (numeric) — notional
- `qty` (numeric) — base asset quantity
- `entry_price` (numeric)
- `tp` (numeric, default 0)
- `sl` (numeric, default 0)
- `status` (text, default 'open') — 'open' | 'closed'
- `closed_pnl` (numeric, nullable) — realized PnL on close
- `opened_at` (timestamptz)
- `closed_at` (timestamptz, nullable)

### copy_trades
- `id` (uuid, PK)
- `user_id` (uuid, NOT NULL, DEFAULT auth.uid(), FK to auth.users)
- `trader_id` (text)
- `trader_name` (text)
- `amount` (numeric)
- `stop_loss_pct` (numeric)
- `pnl` (numeric, default 0)
- `status` (text, default 'active') — 'active' | 'stopped'
- `started_at` (timestamptz)

## 2. Modified Tables

### transactions
- The CHECK constraint on `type` is replaced to also allow 'transfer'.

## 3. Security — RLS
All four new tables have RLS enabled with owner-scoped policies (TO authenticated),
using auth.uid() = user_id for ownership. Four policies per table (SELECT, INSERT,
UPDATE, DELETE). Grants scoped to authenticated only.

## 4. Realtime
Enables realtime replication on wallets, transactions, spot_orders, spot_trades,
futures_positions, and copy_trades so the frontend can subscribe to live changes.
*/

-- ─── spot_orders ───
CREATE TABLE IF NOT EXISTS spot_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  base text NOT NULL,
  quote text NOT NULL DEFAULT 'USDT',
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  type text NOT NULL CHECK (type IN ('limit', 'market', 'stop-limit')),
  price numeric NOT NULL DEFAULT 0,
  stop_price numeric,
  amount numeric NOT NULL,
  filled numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'filled', 'canceled', 'partial')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE spot_orders ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON spot_orders TO authenticated;
GRANT SELECT, INSERT, UPDATE ON spot_orders TO service_role;

DROP POLICY IF EXISTS "spot_orders_select_own" ON spot_orders;
CREATE POLICY "spot_orders_select_own" ON spot_orders FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "spot_orders_insert_own" ON spot_orders;
CREATE POLICY "spot_orders_insert_own" ON spot_orders FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "spot_orders_update_own" ON spot_orders;
CREATE POLICY "spot_orders_update_own" ON spot_orders FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "spot_orders_delete_own" ON spot_orders;
CREATE POLICY "spot_orders_delete_own" ON spot_orders FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS idx_spot_orders_user ON spot_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_spot_orders_status ON spot_orders(status);

-- ─── spot_trades ───
CREATE TABLE IF NOT EXISTS spot_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid,
  symbol text NOT NULL,
  base text NOT NULL,
  side text NOT NULL CHECK (side IN ('buy', 'sell')),
  price numeric NOT NULL,
  amount numeric NOT NULL,
  total numeric NOT NULL,
  fee numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE spot_trades ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON spot_trades TO authenticated;
GRANT SELECT, INSERT ON spot_trades TO service_role;

DROP POLICY IF EXISTS "spot_trades_select_own" ON spot_trades;
CREATE POLICY "spot_trades_select_own" ON spot_trades FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "spot_trades_insert_own" ON spot_trades;
CREATE POLICY "spot_trades_insert_own" ON spot_trades FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "spot_trades_update_own" ON spot_trades;
CREATE POLICY "spot_trades_update_own" ON spot_trades FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "spot_trades_delete_own" ON spot_trades;
CREATE POLICY "spot_trades_delete_own" ON spot_trades FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS idx_spot_trades_user ON spot_trades(user_id);

-- ─── futures_positions ───
CREATE TABLE IF NOT EXISTS futures_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  base text NOT NULL,
  side text NOT NULL CHECK (side IN ('long', 'short')),
  margin_mode text NOT NULL CHECK (margin_mode IN ('cross', 'isolated')),
  leverage int NOT NULL DEFAULT 1,
  margin numeric NOT NULL,
  size numeric NOT NULL,
  qty numeric NOT NULL,
  entry_price numeric NOT NULL,
  tp numeric NOT NULL DEFAULT 0,
  sl numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  closed_pnl numeric,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

ALTER TABLE futures_positions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON futures_positions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON futures_positions TO service_role;

DROP POLICY IF EXISTS "fut_pos_select_own" ON futures_positions;
CREATE POLICY "fut_pos_select_own" ON futures_positions FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "fut_pos_insert_own" ON futures_positions;
CREATE POLICY "fut_pos_insert_own" ON futures_positions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "fut_pos_update_own" ON futures_positions;
CREATE POLICY "fut_pos_update_own" ON futures_positions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "fut_pos_delete_own" ON futures_positions;
CREATE POLICY "fut_pos_delete_own" ON futures_positions FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS idx_fut_pos_user ON futures_positions(user_id);
CREATE INDEX IF NOT EXISTS idx_fut_pos_status ON futures_positions(status);

-- ─── copy_trades ───
CREATE TABLE IF NOT EXISTS copy_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  trader_id text NOT NULL,
  trader_name text NOT NULL,
  amount numeric NOT NULL,
  stop_loss_pct numeric NOT NULL,
  pnl numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped')),
  started_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE copy_trades ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON copy_trades TO authenticated;
GRANT SELECT, INSERT, UPDATE ON copy_trades TO service_role;

DROP POLICY IF EXISTS "copy_trades_select_own" ON copy_trades;
CREATE POLICY "copy_trades_select_own" ON copy_trades FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "copy_trades_insert_own" ON copy_trades;
CREATE POLICY "copy_trades_insert_own" ON copy_trades FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "copy_trades_update_own" ON copy_trades;
CREATE POLICY "copy_trades_update_own" ON copy_trades FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "copy_trades_delete_own" ON copy_trades;
CREATE POLICY "copy_trades_delete_own" ON copy_trades FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS idx_copy_trades_user ON copy_trades(user_id);

-- ─── Extend transactions type constraint to allow 'transfer' ───
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'transactions' AND constraint_name = 'transactions_type_check'
  ) THEN
    ALTER TABLE transactions DROP CONSTRAINT transactions_type_check;
  END IF;
END $$;
ALTER TABLE transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('deposit', 'withdraw', 'transfer'));

-- ─── Enable realtime on all user-facing tables ───
ALTER TABLE wallets REPLICA IDENTITY FULL;
ALTER TABLE transactions REPLICA IDENTITY FULL;
ALTER TABLE spot_orders REPLICA IDENTITY FULL;
ALTER TABLE spot_trades REPLICA IDENTITY FULL;
ALTER TABLE futures_positions REPLICA IDENTITY FULL;
ALTER TABLE copy_trades REPLICA IDENTITY FULL;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public' AND tablename = 'wallets'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.wallets;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public' AND tablename = 'transactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.transactions;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public' AND tablename = 'spot_orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.spot_orders;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public' AND tablename = 'spot_trades'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.spot_trades;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public' AND tablename = 'futures_positions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.futures_positions;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public' AND tablename = 'copy_trades'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.copy_trades;
  END IF;
END $$;
