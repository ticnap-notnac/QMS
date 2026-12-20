-- =============================================================================
-- Migration 043: Harden Audit, Checklist, Report, and Rating RLS Policies
-- Resolves:
--   1. Unrestricted USING (true) RLS on audit_runs and audit_results
--   2. Missing admin bypass & global template support on audit_checklist_items
--   3. Missing RBAC right checks on car_reports, qddr_reports, audit_schedules,
--      and audit_checklist_templates
--   4. Unchecked closed-status / site-isolation on report_ratings
--   5. Position-inherited role & admin-alias gaps in is_current_user_admin()
--      and current_user_has_right()
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. HARDEN RBAC & ADMIN HELPER FUNCTIONS (Position Inheritance + Admin Aliases)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    LEFT JOIN public.positions p ON p.id = u.position_id
    INNER JOIN public.roles r ON r.id = COALESCE(u.role_id, p.role_id)
    WHERE u.auth_id = auth.uid()
      AND COALESCE(u.status, 'ACTIVE')::text <> 'DEACTIVATED'
      AND LOWER(TRIM(r.role_name)) IN (
        'admin',
        'super admin',
        'super_admin',
        'superadmin',
        'system administrator',
        'system_administrator',
        'administrator'
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_has_right(required_right text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_current_user_admin() OR EXISTS (
    SELECT 1
    FROM public.users u
    LEFT JOIN public.positions p ON p.id = u.position_id
    INNER JOIN public.roles r ON r.id = COALESCE(u.role_id, p.role_id)
    WHERE u.auth_id = auth.uid()
      AND COALESCE(u.status, 'ACTIVE')::text <> 'DEACTIVATED'
      AND r.permissions IS NOT NULL
      AND jsonb_typeof(r.permissions -> 'rights') = 'array'
      AND (r.permissions -> 'rights') ? required_right
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_has_page(required_page text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_current_user_admin() OR EXISTS (
    SELECT 1
    FROM public.users u
    LEFT JOIN public.positions p ON p.id = u.position_id
    INNER JOIN public.roles r ON r.id = COALESCE(u.role_id, p.role_id)
    WHERE u.auth_id = auth.uid()
      AND COALESCE(u.status, 'ACTIVE')::text <> 'DEACTIVATED'
      AND r.permissions IS NOT NULL
      AND jsonb_typeof(r.permissions -> 'pages') = 'array'
      AND (r.permissions -> 'pages') ? required_page
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_current_user_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_user_has_right(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_user_has_page(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_has_right(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_has_page(text) TO authenticated;

-- =============================================================================
-- 2. HARDEN audit_runs AND audit_results (Replace Permissive USING (true))
-- =============================================================================

ALTER TABLE public.audit_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit_runs_select" ON public.audit_runs;
DROP POLICY IF EXISTS "audit_runs_insert" ON public.audit_runs;
DROP POLICY IF EXISTS "audit_runs_update" ON public.audit_runs;
DROP POLICY IF EXISTS "audit_runs_delete" ON public.audit_runs;
DROP POLICY IF EXISTS "Site-scoped select audit_runs" ON public.audit_runs;
DROP POLICY IF EXISTS "Site-scoped insert audit_runs" ON public.audit_runs;
DROP POLICY IF EXISTS "Site-scoped update audit_runs" ON public.audit_runs;
DROP POLICY IF EXISTS "Site-scoped delete audit_runs" ON public.audit_runs;

CREATE POLICY "Site-scoped select audit_runs"
  ON public.audit_runs FOR SELECT TO authenticated
  USING (
    public.is_current_user_admin()
    OR EXISTS (
      SELECT 1
      FROM public.audit_schedules s
      WHERE s.id = schedule_id
        AND (s.site_id IS NULL OR s.site_id = public.current_user_site_id())
    )
  );

CREATE POLICY "Site-scoped insert audit_runs"
  ON public.audit_runs FOR INSERT TO authenticated
  WITH CHECK (
    (
      public.is_current_user_admin()
      OR public.current_user_has_right('manage_audit_schedules')
      OR public.current_user_has_page('audit_tools')
    )
    AND EXISTS (
      SELECT 1
      FROM public.audit_schedules s
      WHERE s.id = schedule_id
        AND (public.is_current_user_admin() OR s.site_id IS NOT DISTINCT FROM public.current_user_site_id())
    )
  );

CREATE POLICY "Site-scoped update audit_runs"
  ON public.audit_runs FOR UPDATE TO authenticated
  USING (
    (
      public.is_current_user_admin()
      OR public.current_user_has_right('manage_audit_schedules')
      OR public.current_user_has_page('audit_tools')
    )
    AND EXISTS (
      SELECT 1
      FROM public.audit_schedules s
      WHERE s.id = schedule_id
        AND (public.is_current_user_admin() OR s.site_id IS NOT DISTINCT FROM public.current_user_site_id())
    )
  )
  WITH CHECK (
    (
      public.is_current_user_admin()
      OR public.current_user_has_right('manage_audit_schedules')
      OR public.current_user_has_page('audit_tools')
    )
    AND EXISTS (
      SELECT 1
      FROM public.audit_schedules s
      WHERE s.id = schedule_id
        AND (public.is_current_user_admin() OR s.site_id IS NOT DISTINCT FROM public.current_user_site_id())
    )
  );

CREATE POLICY "Site-scoped delete audit_runs"
  ON public.audit_runs FOR DELETE TO authenticated
  USING (
    (
      public.is_current_user_admin()
      OR public.current_user_has_right('manage_audit_schedules')
    )
    AND EXISTS (
      SELECT 1
      FROM public.audit_schedules s
      WHERE s.id = schedule_id
        AND (public.is_current_user_admin() OR s.site_id IS NOT DISTINCT FROM public.current_user_site_id())
    )
  );

DROP POLICY IF EXISTS "audit_results_select" ON public.audit_results;
DROP POLICY IF EXISTS "audit_results_insert" ON public.audit_results;
DROP POLICY IF EXISTS "audit_results_update" ON public.audit_results;
DROP POLICY IF EXISTS "audit_results_delete" ON public.audit_results;
DROP POLICY IF EXISTS "Site-scoped select audit_results" ON public.audit_results;
DROP POLICY IF EXISTS "Site-scoped insert audit_results" ON public.audit_results;
DROP POLICY IF EXISTS "Site-scoped update audit_results" ON public.audit_results;
DROP POLICY IF EXISTS "Site-scoped delete audit_results" ON public.audit_results;

CREATE POLICY "Site-scoped select audit_results"
  ON public.audit_results FOR SELECT TO authenticated
  USING (
    public.is_current_user_admin()
    OR EXISTS (
      SELECT 1
      FROM public.audit_runs r
      INNER JOIN public.audit_schedules s ON s.id = r.schedule_id
      WHERE r.id = run_id
        AND (s.site_id IS NULL OR s.site_id = public.current_user_site_id())
    )
  );

CREATE POLICY "Site-scoped insert audit_results"
  ON public.audit_results FOR INSERT TO authenticated
  WITH CHECK (
    (
      public.is_current_user_admin()
      OR public.current_user_has_right('manage_audit_schedules')
      OR public.current_user_has_page('audit_tools')
    )
    AND EXISTS (
      SELECT 1
      FROM public.audit_runs r
      INNER JOIN public.audit_schedules s ON s.id = r.schedule_id
      WHERE r.id = run_id
        AND (public.is_current_user_admin() OR s.site_id IS NOT DISTINCT FROM public.current_user_site_id())
    )
  );

CREATE POLICY "Site-scoped update audit_results"
  ON public.audit_results FOR UPDATE TO authenticated
  USING (
    (
      public.is_current_user_admin()
      OR public.current_user_has_right('manage_audit_schedules')
      OR public.current_user_has_page('audit_tools')
    )
    AND EXISTS (
      SELECT 1
      FROM public.audit_runs r
      INNER JOIN public.audit_schedules s ON s.id = r.schedule_id
      WHERE r.id = run_id
        AND (public.is_current_user_admin() OR s.site_id IS NOT DISTINCT FROM public.current_user_site_id())
    )
  )
  WITH CHECK (
    (
      public.is_current_user_admin()
      OR public.current_user_has_right('manage_audit_schedules')
      OR public.current_user_has_page('audit_tools')
    )
    AND EXISTS (
      SELECT 1
      FROM public.audit_runs r
      INNER JOIN public.audit_schedules s ON s.id = r.schedule_id
      WHERE r.id = run_id
        AND (public.is_current_user_admin() OR s.site_id IS NOT DISTINCT FROM public.current_user_site_id())
    )
  );

CREATE POLICY "Site-scoped delete audit_results"
  ON public.audit_results FOR DELETE TO authenticated
  USING (
    (
      public.is_current_user_admin()
      OR public.current_user_has_right('manage_audit_schedules')
      OR public.current_user_has_page('audit_tools')
    )
    AND EXISTS (
      SELECT 1
      FROM public.audit_runs r
      INNER JOIN public.audit_schedules s ON s.id = r.schedule_id
      WHERE r.id = run_id
        AND (public.is_current_user_admin() OR s.site_id IS NOT DISTINCT FROM public.current_user_site_id())
    )
  );

-- =============================================================================
-- 3. HARDEN audit_schedules, audit_checklist_templates & audit_checklist_items
-- =============================================================================

-- audit_schedules
DROP POLICY IF EXISTS "audit_schedules_select_authenticated" ON public.audit_schedules;
DROP POLICY IF EXISTS "audit_schedules_insert_authenticated" ON public.audit_schedules;
DROP POLICY IF EXISTS "audit_schedules_update_authenticated" ON public.audit_schedules;
DROP POLICY IF EXISTS "audit_schedules_delete_authenticated" ON public.audit_schedules;
DROP POLICY IF EXISTS "Site-scoped select audit_schedules" ON public.audit_schedules;
DROP POLICY IF EXISTS "Site-scoped insert audit_schedules" ON public.audit_schedules;
DROP POLICY IF EXISTS "Site-scoped update audit_schedules" ON public.audit_schedules;
DROP POLICY IF EXISTS "Site-scoped delete audit_schedules" ON public.audit_schedules;

CREATE POLICY "Site-scoped select audit_schedules"
  ON public.audit_schedules FOR SELECT TO authenticated
  USING ((site_id IS NULL) OR (site_id = public.current_user_site_id()) OR public.is_current_user_admin());

CREATE POLICY "Site-scoped insert audit_schedules"
  ON public.audit_schedules FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_has_right('manage_audit_schedules')
    AND ((site_id IS NOT DISTINCT FROM public.current_user_site_id()) OR public.is_current_user_admin())
  );

CREATE POLICY "Site-scoped update audit_schedules"
  ON public.audit_schedules FOR UPDATE TO authenticated
  USING (
    (public.current_user_has_right('manage_audit_schedules') OR public.current_user_has_page('audit_tools'))
    AND ((site_id = public.current_user_site_id()) OR public.is_current_user_admin())
  )
  WITH CHECK (
    (public.current_user_has_right('manage_audit_schedules') OR public.current_user_has_page('audit_tools'))
    AND ((site_id IS NOT DISTINCT FROM public.current_user_site_id()) OR public.is_current_user_admin())
  );

CREATE POLICY "Site-scoped delete audit_schedules"
  ON public.audit_schedules FOR DELETE TO authenticated
  USING (
    public.current_user_has_right('manage_audit_schedules')
    AND ((site_id = public.current_user_site_id()) OR public.is_current_user_admin())
  );

-- audit_checklist_templates
DROP POLICY IF EXISTS "Site-scoped select templates" ON public.audit_checklist_templates;
DROP POLICY IF EXISTS "Site-scoped insert templates" ON public.audit_checklist_templates;
DROP POLICY IF EXISTS "Site-scoped update templates" ON public.audit_checklist_templates;
DROP POLICY IF EXISTS "Site-scoped delete templates" ON public.audit_checklist_templates;

CREATE POLICY "Site-scoped select templates"
  ON public.audit_checklist_templates FOR SELECT TO authenticated
  USING ((site_id IS NULL) OR (site_id = public.current_user_site_id()) OR public.is_current_user_admin());

CREATE POLICY "Site-scoped insert templates"
  ON public.audit_checklist_templates FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_has_right('manage_audit_schedules')
    AND ((site_id IS NOT DISTINCT FROM public.current_user_site_id()) OR public.is_current_user_admin())
  );

CREATE POLICY "Site-scoped update templates"
  ON public.audit_checklist_templates FOR UPDATE TO authenticated
  USING (
    public.current_user_has_right('manage_audit_schedules')
    AND ((site_id = public.current_user_site_id()) OR public.is_current_user_admin())
  )
  WITH CHECK (
    public.current_user_has_right('manage_audit_schedules')
    AND ((site_id IS NOT DISTINCT FROM public.current_user_site_id()) OR public.is_current_user_admin())
  );

CREATE POLICY "Site-scoped delete templates"
  ON public.audit_checklist_templates FOR DELETE TO authenticated
  USING (
    public.current_user_has_right('manage_audit_schedules')
    AND ((site_id = public.current_user_site_id()) OR public.is_current_user_admin())
  );

-- audit_checklist_items (add admin bypass + global template support + RBAC check)
DROP POLICY IF EXISTS "Site-scoped select checklist items" ON public.audit_checklist_items;
DROP POLICY IF EXISTS "Site-scoped insert checklist items" ON public.audit_checklist_items;
DROP POLICY IF EXISTS "Site-scoped update checklist items" ON public.audit_checklist_items;
DROP POLICY IF EXISTS "Site-scoped delete checklist items" ON public.audit_checklist_items;

CREATE POLICY "Site-scoped select checklist items"
  ON public.audit_checklist_items FOR SELECT TO authenticated
  USING (
    public.is_current_user_admin()
    OR EXISTS (
      SELECT 1 FROM public.audit_checklist_templates t
      WHERE t.id = template_id
        AND (t.site_id IS NULL OR t.site_id = public.current_user_site_id())
    )
  );

CREATE POLICY "Site-scoped insert checklist items"
  ON public.audit_checklist_items FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_has_right('manage_audit_schedules')
    AND EXISTS (
      SELECT 1 FROM public.audit_checklist_templates t
      WHERE t.id = template_id
        AND (public.is_current_user_admin() OR t.site_id = public.current_user_site_id())
    )
  );

CREATE POLICY "Site-scoped update checklist items"
  ON public.audit_checklist_items FOR UPDATE TO authenticated
  USING (
    public.current_user_has_right('manage_audit_schedules')
    AND EXISTS (
      SELECT 1 FROM public.audit_checklist_templates t
      WHERE t.id = template_id
        AND (public.is_current_user_admin() OR t.site_id = public.current_user_site_id())
    )
  )
  WITH CHECK (
    public.current_user_has_right('manage_audit_schedules')
    AND EXISTS (
      SELECT 1 FROM public.audit_checklist_templates t
      WHERE t.id = template_id
        AND (public.is_current_user_admin() OR t.site_id = public.current_user_site_id())
    )
  );

CREATE POLICY "Site-scoped delete checklist items"
  ON public.audit_checklist_items FOR DELETE TO authenticated
  USING (
    public.current_user_has_right('manage_audit_schedules')
    AND EXISTS (
      SELECT 1 FROM public.audit_checklist_templates t
      WHERE t.id = template_id
        AND (public.is_current_user_admin() OR t.site_id = public.current_user_site_id())
    )
  );

-- =============================================================================
-- 4. HARDEN car_reports AND qddr_reports WRITE POLICIES WITH RBAC RIGHTS
-- =============================================================================

-- car_reports
DROP POLICY IF EXISTS "Site-scoped insert car_reports" ON public.car_reports;
DROP POLICY IF EXISTS "Site-scoped update car_reports" ON public.car_reports;
DROP POLICY IF EXISTS "Site-scoped delete car_reports" ON public.car_reports;

CREATE POLICY "Site-scoped insert car_reports"
  ON public.car_reports FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_has_right('create_car_report')
    AND ((site_id IS NOT DISTINCT FROM public.current_user_site_id()) OR public.is_current_user_admin())
  );

CREATE POLICY "Site-scoped update car_reports"
  ON public.car_reports FOR UPDATE TO authenticated
  USING (
    (
      public.current_user_has_right('edit_delete_report')
      OR public.current_user_has_right('submit_capa')
      OR public.current_user_has_right('verify_car')
      OR public.current_user_has_right('accept_decline_report')
      OR public.current_user_has_right('assign_report')
    )
    AND ((site_id = public.current_user_site_id()) OR public.is_current_user_admin())
  )
  WITH CHECK (
    (
      public.current_user_has_right('edit_delete_report')
      OR public.current_user_has_right('submit_capa')
      OR public.current_user_has_right('verify_car')
      OR public.current_user_has_right('accept_decline_report')
      OR public.current_user_has_right('assign_report')
    )
    AND ((site_id IS NOT DISTINCT FROM public.current_user_site_id()) OR public.is_current_user_admin())
  );

CREATE POLICY "Site-scoped delete car_reports"
  ON public.car_reports FOR DELETE TO authenticated
  USING (
    public.current_user_has_right('edit_delete_report')
    AND ((site_id = public.current_user_site_id()) OR public.is_current_user_admin())
  );

-- qddr_reports
DROP POLICY IF EXISTS "Site-scoped insert qddr_reports" ON public.qddr_reports;
DROP POLICY IF EXISTS "Site-scoped update qddr_reports" ON public.qddr_reports;
DROP POLICY IF EXISTS "Site-scoped delete qddr_reports" ON public.qddr_reports;

CREATE POLICY "Site-scoped insert qddr_reports"
  ON public.qddr_reports FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_has_right('create_qddr_report')
    AND ((site_id IS NOT DISTINCT FROM public.current_user_site_id()) OR public.is_current_user_admin())
  );

CREATE POLICY "Site-scoped update qddr_reports"
  ON public.qddr_reports FOR UPDATE TO authenticated
  USING (
    (
      public.current_user_has_right('edit_delete_report')
      OR public.current_user_has_right('accept_decline_report')
      OR public.current_user_has_right('assign_report')
      OR public.current_user_has_right('create_qddr_report')
    )
    AND ((site_id = public.current_user_site_id()) OR public.is_current_user_admin())
  )
  WITH CHECK (
    (
      public.current_user_has_right('edit_delete_report')
      OR public.current_user_has_right('accept_decline_report')
      OR public.current_user_has_right('assign_report')
      OR public.current_user_has_right('create_qddr_report')
    )
    AND ((site_id IS NOT DISTINCT FROM public.current_user_site_id()) OR public.is_current_user_admin())
  );

CREATE POLICY "Site-scoped delete qddr_reports"
  ON public.qddr_reports FOR DELETE TO authenticated
  USING (
    public.current_user_has_right('edit_delete_report')
    AND ((site_id = public.current_user_site_id()) OR public.is_current_user_admin())
  );

-- =============================================================================
-- 5. HARDEN report_ratings (Closed Reports + Same Site + rate_reports Right)
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'report_ratings'
  ) THEN
    EXECUTE 'ALTER TABLE public.report_ratings ENABLE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS "Allow authenticated insert own report_ratings" ON public.report_ratings';
    EXECUTE 'DROP POLICY IF EXISTS "Allow authenticated update own report_ratings" ON public.report_ratings';
    EXECUTE 'DROP POLICY IF EXISTS "Authenticated users can insert their own ratings" ON public.report_ratings';
    EXECUTE 'DROP POLICY IF EXISTS "Authenticated users can update their own ratings" ON public.report_ratings';

    EXECUTE $policy$
      CREATE POLICY "Allow authenticated insert own report_ratings"
        ON public.report_ratings FOR INSERT TO authenticated
        WITH CHECK (
          public.current_user_has_right('rate_reports')
          AND (select auth.uid()) = user_auth_id
          AND (
            (
              UPPER(report_type) = 'CAR'
              AND EXISTS (
                SELECT 1 FROM public.car_reports c
                WHERE c.id = report_id
                  AND LOWER(COALESCE(c.status, '')) = 'closed'
                  AND (public.is_current_user_admin() OR c.site_id = public.current_user_site_id())
              )
            )
            OR (
              UPPER(report_type) = 'QDDR'
              AND EXISTS (
                SELECT 1 FROM public.qddr_reports q
                WHERE q.id = report_id
                  AND LOWER(COALESCE(q.status, '')) = 'closed'
                  AND (public.is_current_user_admin() OR q.site_id = public.current_user_site_id())
              )
            )
          )
        )
    $policy$;

    EXECUTE $policy$
      CREATE POLICY "Allow authenticated update own report_ratings"
        ON public.report_ratings FOR UPDATE TO authenticated
        USING (
          public.current_user_has_right('rate_reports')
          AND (select auth.uid()) = user_auth_id
        )
        WITH CHECK (
          public.current_user_has_right('rate_reports')
          AND (select auth.uid()) = user_auth_id
          AND (
            (
              UPPER(report_type) = 'CAR'
              AND EXISTS (
                SELECT 1 FROM public.car_reports c
                WHERE c.id = report_id
                  AND LOWER(COALESCE(c.status, '')) = 'closed'
                  AND (public.is_current_user_admin() OR c.site_id = public.current_user_site_id())
              )
            )
            OR (
              UPPER(report_type) = 'QDDR'
              AND EXISTS (
                SELECT 1 FROM public.qddr_reports q
                WHERE q.id = report_id
                  AND LOWER(COALESCE(q.status, '')) = 'closed'
                  AND (public.is_current_user_admin() OR q.site_id = public.current_user_site_id())
              )
            )
          )
        )
    $policy$;
  END IF;
END $$;

COMMIT;
