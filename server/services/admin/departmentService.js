import { supabase } from '../../lib/supabase.js'
import { writeAudit } from '../../lib/audit.js'

// Read---------------------------------------------------------------------------

export async function fetchAllDepartments() {
  const { data, error } = await supabase
    .from('departments')
    .select('id, department_name')
    .order('department_name', { ascending: true })

  return { data: data ?? [], error }
}

// Create---------------------------------------------------------------------------
export async function createDepartment({ departmentName, actorAuthId }) {
  const trimmedName = String(departmentName || '').trim()
  if (!trimmedName) {
    return { data: null, error: null, validationError: 'Department name is required.' }
  }

  const { data, error } = await supabase
    .from('departments')
    .insert([{ department_name: trimmedName }])
    .select('id, department_name')

  if (error) return { data: null, error, validationError: null }

  await _auditSafe({
    action: 'department_create',
    actorAuthId,
    details: _buildAuditDetails(data?.[0], null, trimmedName),
  })

  return { data: data ?? [], error: null, validationError: null }
}

// Update---------------------------------------------------------------------------
export async function updateDepartment({ id, department_name, actorAuthId }) {
  const trimmedName = String(department_name || '').trim()
  if (!trimmedName) {
    return { data: null, error: null, validationError: 'Department name is required.' }
  }

  const { data: existing, error: fetchError } = await supabase
    .from('departments')
    .select('id, department_name')
    .eq('id', id)
    .maybeSingle()

  if (fetchError) return { success: false, error: fetchError }
  if (!existing) return { notFound: true }

  const { data, error } = await supabase
    .from('departments')
    .update({ department_name: trimmedName })
    .eq('id', id)
    .select('id, department_name')

  if (error) return { data: null, error, validationError: null }

  await _auditSafe({
    action: 'department_update',
    actorAuthId,
    details: _buildAuditDetails(data?.[0], null, trimmedName),
  })

  return { data: data ?? [], error: null, validationError: null }
}

// Delete---------------------------------------------------------------------------
export async function deleteDepartment({ id, actorAuthId }) {
  // Fetch for audit details only — not a gate
  const { data: existing, error: fetchError } = await supabase
    .from('departments')
    .select('id, department_name')
    .eq('id', id)
    .maybeSingle()

  if (fetchError) return { success: false, error: fetchError }
  if (!existing) return { success: false, error: { message: 'Department not found.' }, status: 404 }

  const { error } = await supabase.from('departments').delete().eq('id', id)

  if (error) return { success: false, error }

  await _auditSafe({
    action: 'department_delete',
    actorAuthId,
    details: _buildAuditDetails(existing, id, null),
  })

  return { success: true, error: null }
}

// Internal---------------------------------------------------------------------------
async function _auditSafe({ action, actorAuthId, details }) {
  try {
    await writeAudit({
      level: 'audit',
      source: 'departments',
      action,
      userAuthId: actorAuthId,
      details,
    })
  } catch (err) {
    console.warn(`[DepartmentService] Failed to record ${action} audit:`, err?.message ?? err)
  }
}

function _buildAuditDetails(record, fallbackId, fallbackName) {
  return {
    id: record?.id ?? fallbackId ?? null,
    department_name: record?.department_name ?? fallbackName ?? null,
  }
}
