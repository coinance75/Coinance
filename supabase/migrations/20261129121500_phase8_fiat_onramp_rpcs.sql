/*
# Phase 8: Fiat On-Ramp RPCs (Pending Bank Deposits, P2P Sell Settlement, Admin Deposit Approval)

## Overview
Supports all three Buy/Sell Crypto fiat flows with atomic wallet updates and
double-entry `ledger_entries`:
1. `request_pending_deposit`: records a `'pending'` deposit in `transactions` for Bank Transfer until admin approval.
2. `p2p_sell_settlement`: atomically debits `funding` wallet and records `'completed'` payout + double-entry ledger on P2P Sell.
3. `admin_approve_deposit` & `admin_reject_deposit`: lets Super Admins review pending bank deposits in the queue, crediting `funding` + `ledger_entries` + `admin_actions` on approval.
*/

CREATE OR REPLACE FUNCTION public.request_pending_deposit(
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
  v_tx_id uuid;
  v_tx_hash text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;

  PERFORM public.assert_user_active(v_uid);

  v_tx_hash := 'BNK-' || upper(substr(md5(gen_random_uuid()::text), 1, 10));

  INSERT INTO public.transactions (user_id, asset, type, network, amount, fee, address, status, tx_hash)
  VALUES (v_uid, p_asset, 'deposit', p_network, p_amount, 0, p_address, 'pending', v_tx_hash)
  RETURNING id INTO v_tx_id;

  RETURN v_tx_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.p2p_sell_settlement(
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
  v_wallet record;
  v_tx_id uuid;
  v_tx_hash text;
  v_entry_id text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;

  v_email := public.assert_user_active(v_uid);

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = v_uid AND asset = p_asset AND wallet_type = 'funding'
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.balance < p_amount THEN
    RAISE EXCEPTION 'Insufficient % balance in funding wallet', p_asset;
  END IF;

  UPDATE public.wallets
  SET balance = balance - p_amount
  WHERE id = v_wallet.id;

  v_tx_hash := 'P2P-' || upper(substr(md5(gen_random_uuid()::text), 1, 10));

  INSERT INTO public.transactions (user_id, asset, type, network, amount, fee, address, status, tx_hash)
  VALUES (v_uid, p_asset, 'withdraw', p_network, p_amount, 0, p_address, 'completed', v_tx_hash)
  RETURNING id INTO v_tx_id;

  v_entry_id := 'LED-P2P-' || substr(REPLACE(v_tx_id::text, '-', ''), 1, 12);
  PERFORM public.insert_ledger_row(
    v_entry_id, v_uid, v_email, 'user_liability', 'withdrawal', p_asset, p_amount, 0,
    jsonb_build_object('txId', v_tx_id, 'network', p_network, 'source', 'p2p_sell')
  );
  PERFORM public.insert_ledger_row(
    v_entry_id, v_uid, v_email, 'hot_wallet', 'withdrawal', p_asset, 0, p_amount,
    jsonb_build_object('txId', v_tx_id, 'network', p_network, 'source', 'p2p_sell')
  );

  RETURN v_tx_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_approve_deposit(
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
  v_entry_id text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  SELECT * INTO v_tx FROM public.transactions WHERE id = p_tx_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found';
  END IF;
  IF v_tx.type <> 'deposit' THEN
    RAISE EXCEPTION 'Transaction is not a deposit';
  END IF;
  IF v_tx.status <> 'pending' THEN
    RAISE EXCEPTION 'Transaction is not pending';
  END IF;

  SELECT email INTO v_email FROM public.profiles WHERE id = v_tx.user_id;

  INSERT INTO public.wallets (user_id, asset, wallet_type, balance, locked)
  VALUES (v_tx.user_id, v_tx.asset, 'funding', v_tx.amount, 0)
  ON CONFLICT (user_id, asset, wallet_type)
  DO UPDATE SET balance = public.wallets.balance + EXCLUDED.balance;

  UPDATE public.transactions SET status = 'completed' WHERE id = v_tx.id;

  v_entry_id := 'LED-DEP-' || substr(REPLACE(v_tx.id::text, '-', ''), 1, 12);
  PERFORM public.insert_ledger_row(
    v_entry_id, v_tx.user_id, v_email, 'hot_wallet', 'deposit', v_tx.asset, v_tx.amount, 0,
    jsonb_build_object('txId', v_tx.id, 'network', v_tx.network, 'approvedBy', v_admin_id)
  );
  PERFORM public.insert_ledger_row(
    v_entry_id, v_tx.user_id, v_email, 'user_liability', 'deposit', v_tx.asset, 0, v_tx.amount,
    jsonb_build_object('txId', v_tx.id, 'network', v_tx.network, 'approvedBy', v_admin_id)
  );

  INSERT INTO public.admin_actions (admin_id, target_user_id, action, reason, amount, metadata)
  VALUES (v_admin_id, v_tx.user_id, 'deposit_approve', p_reason, v_tx.amount, jsonb_build_object('txId', v_tx.id));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_deposit(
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
  IF v_tx.type <> 'deposit' THEN
    RAISE EXCEPTION 'Transaction is not a deposit';
  END IF;
  IF v_tx.status <> 'pending' THEN
    RAISE EXCEPTION 'Transaction is not pending';
  END IF;

  UPDATE public.transactions SET status = 'rejected' WHERE id = v_tx.id;

  INSERT INTO public.admin_actions (admin_id, target_user_id, action, reason, amount, metadata)
  VALUES (v_admin_id, v_tx.user_id, 'deposit_reject', p_reason, v_tx.amount, jsonb_build_object('txId', v_tx.id));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_pending_deposit(text, text, numeric, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.p2p_sell_settlement(text, text, numeric, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_approve_deposit(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_reject_deposit(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.request_pending_deposit(text, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.p2p_sell_settlement(text, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approve_deposit(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_deposit(uuid, text) TO authenticated;
