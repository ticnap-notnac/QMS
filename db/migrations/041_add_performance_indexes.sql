-- 041_add_performance_indexes.sql
-- Description: Adds B-tree indexes to active high-traffic tables (CAR, QDDR, Audits, System Logs)
-- to eliminate sequential table scans on dashboard, reports, compliance, DCC, and log queries.

-- 1. CAR Reports Indexes
CREATE INDEX IF NOT EXISTS idx_car_reports_status_created_at
  ON public.car_reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_car_reports_target_verification_date
  ON public.car_reports (target_verification_date)
  WHERE target_verification_date IS NOT NULL;

-- 2. QDDR Reports Indexes
CREATE INDEX IF NOT EXISTS idx_qddr_reports_status_created_at
  ON public.qddr_reports (status, created_at DESC);

-- 3. Audit Results, Runs & Schedules Indexes
CREATE INDEX IF NOT EXISTS idx_audit_results_run_id
  ON public.audit_results (run_id);

CREATE INDEX IF NOT EXISTS idx_audit_results_status
  ON public.audit_results (status);

CREATE INDEX IF NOT EXISTS idx_audit_runs_completed_at
  ON public.audit_runs (completed_at DESC)
  WHERE completed_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_runs_schedule_id
  ON public.audit_runs (schedule_id);

CREATE INDEX IF NOT EXISTS idx_audit_schedules_scheduled_date
  ON public.audit_schedules (scheduled_date);

-- 4. System Logs Indexes
CREATE INDEX IF NOT EXISTS idx_system_logs_created_at
  ON public.system_logs (created_at DESC);
