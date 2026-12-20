-- =============================================================================
-- Migration 044: Fix Foreign Keys Blocking User Deletion
-- =============================================================================
-- Converts NO ACTION / RESTRICT foreign keys on nullable user-reference columns
-- (both public.users(id) and auth.users(id)) to ON DELETE SET NULL so deleting
-- a user in Admin Panel succeeds cleanly without orphaned reports or 500 errors.

BEGIN;

DO $$
DECLARE
  fk RECORD;
  cols text;
BEGIN
  FOR fk IN
    SELECT
      c.conname AS constraint_name,
      n.nspname AS table_schema,
      t.relname AS table_name,
      rn.nspname AS ref_schema,
      rt.relname AS ref_table,
      array_agg(a.attname ORDER BY u.ord) AS local_cols,
      array_agg(ra.attname ORDER BY u.ord) AS ref_cols,
      bool_and(NOT a.attnotnull) AS all_nullable
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_class rt ON rt.oid = c.confrelid
    JOIN pg_namespace rn ON rn.oid = rt.relnamespace
    JOIN LATERAL unnest(c.conkey, c.confkey) WITH ORDINALITY AS u(attnum, refattnum, ord) ON true
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum
    JOIN pg_attribute ra ON ra.attrelid = c.confrelid AND ra.attnum = u.refattnum
    WHERE c.contype = 'f'
      AND n.nspname = 'public'
      AND (
        (rn.nspname = 'public' AND rt.relname = 'users')
        OR (rn.nspname = 'auth' AND rt.relname = 'users')
      )
      AND c.confdeltype IN ('a', 'r') -- NO ACTION or RESTRICT
    GROUP BY c.conname, n.nspname, t.relname, rn.nspname, rt.relname
  LOOP
    IF fk.all_nullable THEN
      SELECT string_agg(quote_ident(col), ', ') INTO cols FROM unnest(fk.local_cols) AS col;
      EXECUTE format(
        'ALTER TABLE %I.%I DROP CONSTRAINT %I',
        fk.table_schema, fk.table_name, fk.constraint_name
      );
      EXECUTE format(
        'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES %I.%I (%s) ON DELETE SET NULL',
        fk.table_schema,
        fk.table_name,
        fk.constraint_name,
        cols,
        fk.ref_schema,
        fk.ref_table,
        (SELECT string_agg(quote_ident(col), ', ') FROM unnest(fk.ref_cols) AS col)
      );
    END IF;
  END LOOP;
END $$;

COMMIT;
