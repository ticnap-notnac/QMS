-- Migration 042: Enable RLS on integration tables and add atomic stock deduction RPC
-- Locks down public.api_keys, public.external_inventory_items, public.integration_webhooks,
-- and public.integration_sync_logs so anon/authenticated PostgREST clients cannot read
-- key hashes, webhook HMAC secrets, or integration records directly.
-- Express backend accesses these tables via service_role (which bypasses RLS).

DO $$
BEGIN
  IF to_regclass('public.api_keys') IS NOT NULL THEN
    ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.api_keys FROM anon, authenticated;
  END IF;

  IF to_regclass('public.external_inventory_items') IS NOT NULL THEN
    ALTER TABLE public.external_inventory_items ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.external_inventory_items FROM anon, authenticated;
  END IF;

  IF to_regclass('public.integration_webhooks') IS NOT NULL THEN
    ALTER TABLE public.integration_webhooks ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.integration_webhooks FROM anon, authenticated;
  END IF;

  IF to_regclass('public.integration_sync_logs') IS NOT NULL THEN
    ALTER TABLE public.integration_sync_logs ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.integration_sync_logs FROM anon, authenticated;
  END IF;
END
$$;

-- Atomic row-locked stock deduction to prevent lost updates on concurrent QDDR closures
CREATE OR REPLACE FUNCTION public.deduct_external_inventory_stock(
  p_item_id INTEGER,
  p_qty INTEGER,
  p_qddr_ref TEXT DEFAULT NULL
)
RETURNS TABLE (
  id INTEGER,
  batch_code_su_number TEXT,
  previous_stock_qty INTEGER,
  deducted_amount INTEGER,
  new_stock_qty INTEGER,
  total_deducted_qty INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_stock INTEGER;
  v_qty INTEGER := GREATEST(0, COALESCE(p_qty, 0));
BEGIN
  SELECT COALESCE(e.current_stock_qty, 0)
  INTO v_prev_stock
  FROM public.external_inventory_items e
  WHERE e.id = p_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE public.external_inventory_items e
  SET
    current_stock_qty = GREATEST(0, v_prev_stock - v_qty),
    deducted_qty = COALESCE(e.deducted_qty, 0) + v_qty,
    last_qddr_ref = COALESCE(p_qddr_ref, e.last_qddr_ref),
    updated_at = NOW()
  WHERE e.id = p_item_id
  RETURNING
    e.id,
    e.batch_code_su_number,
    v_prev_stock,
    v_qty,
    e.current_stock_qty,
    e.deducted_qty;
END;
$$;

REVOKE ALL ON FUNCTION public.deduct_external_inventory_stock(INTEGER, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deduct_external_inventory_stock(INTEGER, INTEGER, TEXT) TO service_role;
