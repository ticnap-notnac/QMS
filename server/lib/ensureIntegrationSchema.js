import pg from 'pg'
import logger from '../utils/logger.js'

const { Pool } = pg

let schemaEnsured = false
let schemaEnsurePromise = null
let poolInstance = null

export function getPgPool() {
  if (poolInstance) return poolInstance
  const connectionString = process.env.PG_BOSS_DATABASE_URL || process.env.DATABASE_URL
  if (!connectionString) return null

  poolInstance = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 2,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 8000
  })

  poolInstance.on('error', (err) => {
    logger.warn(`[integrationSchema] PG pool idle error: ${err.message}`)
  })

  return poolInstance
}

/**
 * Ensures the 3-Tier External Inventory Integration tables exist in PostgreSQL/Supabase:
 * 1. public.api_keys
 * 2. public.external_inventory_items
 * 3. public.integration_webhooks
 * 4. public.integration_sync_logs
 */
export async function ensureIntegrationSchema() {
  if (schemaEnsured) return true
  if (schemaEnsurePromise) return schemaEnsurePromise

  const pool = getPgPool()
  if (!pool) {
    logger.warn('[integrationSchema] No DATABASE_URL configured; skipping auto-DDL migration.')
    return false
  }

  schemaEnsurePromise = (async () => {

  const ddl = `
    CREATE TABLE IF NOT EXISTS public.api_keys (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      scopes TEXT[] NOT NULL DEFAULT ARRAY['inventory:write', 'inventory:read', 'qddr:read'],
      is_active BOOLEAN NOT NULL DEFAULT true,
      last_used_at TIMESTAMPTZ NULL,
      expires_at TIMESTAMPTZ NULL,
      created_by TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS public.external_inventory_items (
      id SERIAL PRIMARY KEY,
      batch_code_su_number TEXT NOT NULL UNIQUE,
      material_code TEXT NULL,
      material_description TEXT NULL,
      expiry_date TEXT NULL,
      po_reference TEXT NULL,
      drwb_number TEXT NULL,
      brand_supplier TEXT NULL,
      trucker_broker TEXT NULL,
      plate_number TEXT NULL,
      container_number TEXT NULL,
      location TEXT NULL,
      initial_stock_qty INTEGER NOT NULL DEFAULT 0,
      current_stock_qty INTEGER NOT NULL DEFAULT 0,
      deducted_qty INTEGER NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'cases',
      source TEXT NOT NULL DEFAULT 'api',
      last_qddr_ref TEXT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_ext_inv_batch_su ON public.external_inventory_items (batch_code_su_number);
    CREATE INDEX IF NOT EXISTS idx_ext_inv_material_code ON public.external_inventory_items (material_code);

    CREATE TABLE IF NOT EXISTS public.integration_webhooks (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      target_url TEXT NOT NULL,
      secret_token TEXT NOT NULL,
      events TEXT[] NOT NULL DEFAULT ARRAY['qddr.closed'],
      is_active BOOLEAN NOT NULL DEFAULT true,
      last_triggered_at TIMESTAMPTZ NULL,
      last_status_code INTEGER NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS public.integration_sync_logs (
      id SERIAL PRIMARY KEY,
      direction TEXT NOT NULL DEFAULT 'inbound',
      channel TEXT NOT NULL DEFAULT 'api',
      event_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'success',
      key_prefix TEXT NULL,
      reference_no TEXT NULL,
      summary TEXT NULL,
      payload JSONB NULL,
      ip_address TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE public.qddr_reports
      ADD COLUMN IF NOT EXISTS inventory_sync_status TEXT DEFAULT 'pending',
      ADD COLUMN IF NOT EXISTS inventory_synced_at TIMESTAMPTZ NULL;

    -- Lock down integration tables via RLS (Express backend accesses them via service_role)
    ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.external_inventory_items ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.integration_webhooks ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.integration_sync_logs ENABLE ROW LEVEL SECURITY;

    REVOKE ALL ON TABLE public.api_keys FROM anon, authenticated;
    REVOKE ALL ON TABLE public.external_inventory_items FROM anon, authenticated;
    REVOKE ALL ON TABLE public.integration_webhooks FROM anon, authenticated;
    REVOKE ALL ON TABLE public.integration_sync_logs FROM anon, authenticated;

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
  `

  try {
    await pool.query(ddl)
    schemaEnsured = true
    logger.info('[integrationSchema] External Inventory Integration schema verified/created.')
    return true
  } catch (err) {
    logger.warn(`[integrationSchema] Auto-DDL warning: ${err.message}`)
    return false
  } finally {
    schemaEnsurePromise = null
  }
  })()

  return schemaEnsurePromise
}
