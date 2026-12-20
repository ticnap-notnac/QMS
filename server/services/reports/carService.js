import { supabase } from '../../lib/supabase.js'
import { CAR_STATUS } from '../../../shared/constants.js'
import { safeCreateNotificationsForRolesAndDepartment } from '../../lib/notificationHelper.js'
import { writeAudit } from '../../lib/audit.js'
import { encryptFields, decryptFields, decryptRows, CAR_ENCRYPTED_FIELDS } from '../../utils/crypto.js'
import { fetchUserRoleAndPermissions } from '../../middlewares/roleMiddleware.js'

const CAR_SELECT_NO_EMBEDDING = [
  'id', 'reference_no', 'requesting_department', 'responsible_department',
  'requestor', 'recipient', 'date', 'reason_reissue', 'no_reply',
  're_corrective_action', 'type_of_nonconformance', 'others',
  'product_material_name', 'model_type', 'control_no', 'affected_quantity',
  'details_of_nonconformance', 'request_date', 'prepared_by_audited_by',
  'acknowledged_by', 'acknowledged_by_name', 'acknowledged_by_position',
  'status', 'created_at', 'updated_at', 'root_cause_analysis',
  'corrective_action', 'preventive_action', 'capa_submitted_at',
  'verification_notes', 'verification_date', 'verified_by',
  'audit_schedule_id', 'audit_result_id', 'resolution_time', 'site_id',
  'verification_rating', 'target_verification_date', 'trend_cluster_id',
  'average_rating', 'ratings_count'
].join(', ')

function parseOptionalInt(val) {
  if (val === null || val === undefined || String(val).trim() === '') return null
  const num = Number(val)
  return Number.isFinite(num) ? Math.trunc(num) : null
}

function normalizeText(value) {
  return String(value || '').trim()
}

function normalizeRole(value) {
  return normalizeText(value).toLowerCase()
}

function isAdminRole(roleName) {
  const norm = normalizeRole(roleName)
  if (!norm) return false
  return (
    norm === 'admin' ||
    norm === 'super admin' ||
    norm === 'super_admin' ||
    norm === 'system administrator' ||
    norm === 'system_administrator' ||
    norm === 'administrator' ||
    norm === 'superadmin'
  )
}

export async function assertSameSiteOrAdmin(actorAuthId, targetSiteId, actionDescription = 'modify CARs') {
  if (!actorAuthId || !targetSiteId) return
  const { profile, roleName } = await fetchUserRoleAndPermissions(actorAuthId)
  if (!profile || isAdminRole(roleName)) return
  if (profile.site_id && String(profile.site_id) !== String(targetSiteId)) {
    const err = new Error(`You can only ${actionDescription} belonging to your assigned site.`)
    err.status = 403
    throw err
  }
}

function isPrivilegedCarVerifier(roleName, permissions = null) {
  const norm = normalizeRole(roleName)
  if (isAdminRole(norm) || ['qa officer', 'auditor', 'quality assurance'].includes(norm)) {
    return true
  }
  const pages = Array.isArray(permissions?.pages) ? permissions.pages : []
  const rights = Array.isArray(permissions?.rights) ? permissions.rights : []
  return (
    pages.includes('audit_tools') ||
    pages.includes('iso') ||
    rights.includes('manage_iso') ||
    rights.includes('edit_delete_report')
  )
}

async function getUserProfileByAuthId(authId) {
  if (!authId) return null

  const { data: profile, error } = await supabase
    .from('users')
    .select('id, auth_id, role_id, position_id, department_id, site_id, user_name, first_name, last_name, roles(role_name, permissions), positions(role_id, roles(role_name, permissions)), departments(department_name)')
    .eq('auth_id', authId)
    .maybeSingle()

  if (error) throw error
  if (!profile) return null

  let resolvedRoleId = profile.role_id || profile.positions?.role_id || null
  let roleName = profile.roles?.role_name || profile.positions?.roles?.role_name || null
  let permissions = profile.roles?.permissions || profile.positions?.roles?.permissions || null
  let departmentName = profile.departments?.department_name || null

  // Fallbacks for test mocks that do not return joined relations
  if (!resolvedRoleId && profile.position_id && !profile.positions) {
    const { data: posData } = await supabase
      .from('positions')
      .select('role_id')
      .eq('id', profile.position_id)
      .maybeSingle()
    if (posData?.role_id) resolvedRoleId = posData.role_id
  }

  if (resolvedRoleId && !roleName) {
    const { data: roleData, error: roleError } = await supabase
      .from('roles')
      .select('role_name, permissions')
      .eq('id', resolvedRoleId)
      .maybeSingle()
    if (roleError) throw roleError
    roleName = roleData?.role_name || null
    permissions = roleData?.permissions || null
  }

  if (profile.department_id && !departmentName && !profile.departments) {
    const { data: departmentData, error: departmentError } = await supabase
      .from('departments')
      .select('department_name')
      .eq('id', profile.department_id)
      .maybeSingle()
    if (departmentError) throw departmentError
    departmentName = departmentData?.department_name || null
  }

  return { ...profile, role_name: roleName, permissions, department_name: departmentName }
}

async function resolveDepartmentIdByName(preferredNames = []) {
  const normalizedNames = preferredNames
    .map((name) => normalizeText(name).toLowerCase())
    .filter(Boolean)

  if (normalizedNames.length === 0) return null

  const { data, error } = await supabase
    .from('departments')
    .select('id, department_name')

  if (error) throw error

  const match = (data || []).find((department) =>
    normalizedNames.includes(normalizeText(department.department_name).toLowerCase())
  )

  return match?.id ?? null
}

function buildCarReferenceNumber(recordsOrLatestRef) {
  if (Array.isArray(recordsOrLatestRef)) {
    let maxSeq = 0
    for (const r of recordsOrLatestRef) {
      const match = String(r?.reference_no || '').match(/^CAR-(\d+)$/i)
      if (match) {
        const seq = parseInt(match[1], 10)
        if (seq > maxSeq) maxSeq = seq
      }
    }
    return maxSeq
  }
  const match = String(recordsOrLatestRef || '').match(/^CAR-(\d+)$/i)
  if (!match) return 0
  return Number(match[1]) || 0
}

/**
 * Creates a new CAR report.
 *
 * @param {Object} params
 * @param {Object} params.body
 * @param {string} params.reportedByAuthId
 * @returns {Promise<{data: Object}>}
 */
async function upsertNonConformanceType(typeName) {
  const trimmed = normalizeText(typeName)
  if (!trimmed) return null

  try {
    const { data: existing } = await supabase
      .from('issue_types')
      .select('id, issue_type_name')
      .ilike('issue_type_name', trimmed)
      .maybeSingle()

    if (existing) return existing.issue_type_name

    const { data: inserted } = await supabase
      .from('issue_types')
      .upsert([{ issue_type_name: trimmed }], { onConflict: 'issue_type_name', ignoreDuplicates: true })
      .select('issue_type_name')
      .maybeSingle()

    return inserted?.issue_type_name || trimmed
  } catch (err) {
    console.warn('[carService] Failed to upsert non-conformance type into issue_types:', err.message || err)
    return trimmed
  }
}

async function upsertProductMaterialName(productName) {
  const trimmed = normalizeText(productName)
  if (!trimmed) return null

  try {
    const { data: existing } = await supabase
      .from('products')
      .select('id, product_name')
      .ilike('product_name', trimmed)
      .maybeSingle()

    if (existing) return existing.product_name

    const { data: inserted } = await supabase
      .from('products')
      .upsert([{ product_name: trimmed }], { onConflict: 'product_name', ignoreDuplicates: true })
      .select('product_name')
      .maybeSingle()

    return inserted?.product_name || trimmed
  } catch (err) {
    console.warn('[carService] Failed to upsert product/material name into products:', err.message || err)
    return trimmed
  }
}

export async function createCarReport({ body, reportedByAuthId }) {
  const {
    requesting_department,
    responsible_department,
    requestor,
    recipient,
    date,
    reason_reissue,
    no_reply,
    re_corrective_action,
    type_of_nonconformance,
    others,
    product_material_name,
    model_type,
    control_no,
    affected_quantity,
    details_of_nonconformance,
    request_date,
    clause_ids,
    audit_schedule_id,
    audit_result_id
  } = body || {}

  const getNextRef = async () => {
    if (typeof supabase.rpc === 'function') {
      const { data: rpcRef, error: rpcErr } = await supabase.rpc('next_report_reference', {
        p_type: 'CAR',
      })
      if (!rpcErr && rpcRef) return rpcRef
    }

    const { data: records, error: latestError } = await supabase
      .from('car_reports')
      .select('reference_no')
      .ilike('reference_no', 'CAR-%')
      .order('id', { ascending: false })
      .limit(1000)

    if (latestError) {
      const customErr = new Error(`Database error getting latest CAR ref: ${latestError.message}`)
      customErr.status = 500
      throw customErr
    }

    const maxSeq = buildCarReferenceNumber(records || [])
    return `CAR-${String(maxSeq + 1).padStart(3, '0')}`
  }

  const [
    { data: creatorObj },
    resolvedTypeOfNonconformance,
    resolvedProductMaterialName,
    initialReferenceNo
  ] = await Promise.all([
    supabase
      .from('users')
      .select('id, site_id')
      .eq('auth_id', reportedByAuthId)
      .maybeSingle(),
    upsertNonConformanceType(type_of_nonconformance),
    upsertProductMaterialName(product_material_name),
    getNextRef()
  ])

  let generatedReferenceNo = initialReferenceNo
  let data = null
  let error = null

  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) {
      generatedReferenceNo = await getNextRef()
    }

    const payload = {
      reference_no: generatedReferenceNo,
      requesting_department,
      responsible_department,
      requestor,
      recipient,
      date: date ? date : null,
      reason_reissue,
      no_reply: Boolean(no_reply),
      re_corrective_action: Boolean(re_corrective_action),
      type_of_nonconformance: resolvedTypeOfNonconformance,
      others,
      product_material_name: resolvedProductMaterialName,
      model_type,
      control_no,
      affected_quantity: parseOptionalInt(affected_quantity),
      details_of_nonconformance,
      request_date: request_date ? request_date : null,
      audit_schedule_id: audit_schedule_id || null,
      audit_result_id: audit_result_id || null,
      status: CAR_STATUS.OPEN,
      prepared_by_audited_by: creatorObj?.id || null,
      site_id: creatorObj?.site_id || null
    }

    const encryptedPayload = encryptFields(payload, CAR_ENCRYPTED_FIELDS)
    const res = await supabase.from('car_reports').insert(encryptedPayload).select(CAR_SELECT_NO_EMBEDDING).maybeSingle()
    if (!res.error) {
      data = decryptFields(res.data, CAR_ENCRYPTED_FIELDS)
      error = null
      break
    }
    error = res.error
    if (res.error.code !== '23505') break
  }

  if (error) {
    const customErr = new Error(`Database error creating CAR: ${error.message}`)
    customErr.status = 500
    throw customErr
  }

  if (data?.id && Array.isArray(clause_ids) && clause_ids.length > 0) {
    const linkRows = clause_ids
      .map(cid => String(cid).trim())
      .filter(cid => cid.length > 0)
      .map(cid => ({ car_report_id: data.id, clause_id: cid }))

    if (linkRows.length > 0) {
      const { error: linkError } = await supabase
        .from('car_clause_links')
        .insert(linkRows)

      if (linkError) {
        console.warn('[carService] Failed to insert car_clause_links:', linkError.message)
      }
    }
  }

  if (data?.id) {
    import('../ai/trendClusteringService.js').then(m => {
      m.analyzeAndClusterCarReportInBackground(data.id)
    }).catch(err => {
      console.warn('[carService] Failed to trigger CAR trend clustering:', err.message)
    })
  }

  return { data }
}

/**
 * Submits a CAPA report for an existing CAR.
 *
 * @param {Object} params
 * @param {string|number} params.carId
 * @param {string} params.rootCauseAnalysis
 * @param {string} params.correctiveAction
 * @param {string} params.preventiveAction
 * @param {string} params.targetVerificationDate
 * @param {string} params.actorAuthId
 * @returns {Promise<{data: Object}>}
 */
export async function submitCapaReport({ carId, rootCauseAnalysis, correctiveAction, preventiveAction, targetVerificationDate, actorAuthId }) {
  const { data: existing, error: findError } = await supabase
    .from('car_reports')
    .select('id, reference_no, status, requesting_department, responsible_department, site_id')
    .eq('id', carId)
    .maybeSingle()

  if (findError) throw findError
  if (!existing) {
    const err = new Error('CAR report not found')
    err.status = 404
    throw err
  }

  await assertSameSiteOrAdmin(actorAuthId, existing.site_id, 'submit CAPA plans for CARs')

  const existingStatus = String(existing.status || '').toLowerCase()
  if (existingStatus === CAR_STATUS.CLOSED) {
    const err = new Error('Cannot submit a CAPA plan for a closed CAR report.')
    err.status = 400
    throw err
  }
  if (existingStatus === CAR_STATUS.DELETED) {
    const err = new Error('Cannot submit a CAPA plan for a deleted CAR report.')
    err.status = 400
    throw err
  }

  const capaUpdatePayload = encryptFields({
    root_cause_analysis: rootCauseAnalysis,
    corrective_action: correctiveAction,
    preventive_action: preventiveAction,
    target_verification_date: targetVerificationDate || null,
    capa_submitted_at: new Date().toISOString(),
    status: CAR_STATUS.UNDER_VERIFICATION
  }, CAR_ENCRYPTED_FIELDS)

  const { data: rawData, error } = await supabase
    .from('car_reports')
    .update(capaUpdatePayload)
    .eq('id', carId)
    .select(CAR_SELECT_NO_EMBEDDING)
    .maybeSingle()

  if (error) throw error
  const data = decryptFields(rawData, CAR_ENCRYPTED_FIELDS)

  try {
    const departmentId = await resolveDepartmentIdByName([
      existing?.responsible_department,
      existing?.requesting_department
    ])

    await safeCreateNotificationsForRolesAndDepartment({
      globalRoleNames: departmentId ? ['admin', 'qa officer'] : ['admin', 'qa officer', 'user'],
      departmentRoleNames: departmentId ? ['user'] : [],
      departmentId,
      title: `CAR VoE Pending: ${existing.reference_no}`,
      message: `A CAPA plan has been submitted for ${existing.reference_no}. Please verify the effectiveness in your department.`,
      type: 'warning',
      reportId: existing.id,
      siteId: existing.site_id ?? null
    })
  } catch (err) {
    console.warn('Failed to send CAPA alerts:', err.message || err)
  }

  try {
    const { writeAudit } = await import('../../lib/audit.js')
    await writeAudit({
      level: 'audit',
      source: 'car_reports',
      action: 'car_capa_submit',
      userAuthId: actorAuthId,
      details: { id: carId, reference_no: existing.reference_no }
    })
  } catch (err) {
    console.warn('Failed to write CAPA audit log:', err.message || err)
  }

  return { data }
}

/**
 * Verifies the effectiveness of a CAR.
 *
 * @param {Object} params
 * @param {string|number} params.carId
 * @param {string} params.outcome
 * @param {string} params.notes
 * @param {number|string} params.verificationRating
 * @param {string} params.actorAuthId
 * @returns {Promise<{data: Object}>}
 */
export async function verifyCarEffectiveness({ carId, outcome, notes, verificationRating, actorAuthId }) {
  const { data: existing, error: findError } = await supabase
    .from('car_reports')
    .select('id, reference_no, status, requesting_department, responsible_department, site_id')
    .eq('id', carId)
    .maybeSingle()

  if (findError) throw findError
  if (!existing) {
    const err = new Error('CAR report not found')
    err.status = 404
    throw err
  }

  if (String(existing.status || '').toLowerCase() !== CAR_STATUS.UNDER_VERIFICATION) {
    const err = new Error('Only CAR reports under verification can be verified.')
    err.status = 400
    throw err
  }

  const profile = await getUserProfileByAuthId(actorAuthId)
  if (!profile) {
    const err = new Error('Current user profile not found')
    err.status = 403
    throw err
  }

  if (!isAdminRole(profile.role_name) && profile.site_id && existing.site_id && String(profile.site_id) !== String(existing.site_id)) {
    const err = new Error('You can only verify CARs belonging to your assigned site.')
    err.status = 403
    throw err
  }

  const isPrivileged = isPrivilegedCarVerifier(profile.role_name, profile.permissions)
  const hasExplicitVerifyRight = Array.isArray(profile.permissions?.rights) && profile.permissions.rights.includes('verify_car')
  if (!isPrivileged && !hasExplicitVerifyRight) {
    const userDepartmentName = normalizeText(profile.department_name).toLowerCase()
    const allowedDepartmentNames = [existing.responsible_department, existing.requesting_department]
      .map((name) => normalizeText(name).toLowerCase())
      .filter(Boolean)

    if (!userDepartmentName || (allowedDepartmentNames.length > 0 && !allowedDepartmentNames.includes(userDepartmentName))) {
      const err = new Error('You can only verify CARs in your own department.')
      err.status = 403
      throw err
    }
  }

  const status = outcome === 'effective' ? CAR_STATUS.CLOSED : CAR_STATUS.OPEN

  const verifyUpdatePayload = encryptFields({
    verification_notes: notes,
    verification_date: outcome === 'effective' ? new Date().toISOString() : null,
    verified_by: outcome === 'effective' ? actorAuthId : null,
    verification_rating: verificationRating ? String(verificationRating).trim() : null,
    status: status
  }, CAR_ENCRYPTED_FIELDS)

  const { data: rawData, error } = await supabase
    .from('car_reports')
    .update(verifyUpdatePayload)
    .eq('id', carId)
    .select(CAR_SELECT_NO_EMBEDDING)
    .maybeSingle()

  if (error) throw error
  const data = decryptFields(rawData, CAR_ENCRYPTED_FIELDS)

  if (status === CAR_STATUS.CLOSED && data) {
    const initialStarRating = parseStarRatingValue(verificationRating)
    autoPromoteCarToCaseRepository(data)
      .then(async () => {
        if (initialStarRating && actorAuthId) {
          await rateCarReport({ carId: data.id, rating: initialStarRating, actorAuthId }).catch((rateErr) => {
            console.warn('[carService] Failed to seed initial VoE rating:', rateErr.message || rateErr)
          })
        }
      })
      .catch((err) => {
        console.warn('[carService] Failed to auto-promote CAR to case repository:', err.message || err)
      })
  }

  try {
    await writeAudit({
      level: 'audit',
      source: 'car_reports',
      action: 'car_voe_verify',
      userAuthId: actorAuthId,
      details: { id: carId, reference_no: existing.reference_no, outcome, status }
    })
  } catch (err) {
    console.warn('Failed to write VoE audit log:', err.message || err)
  }

  return { data }
}

/**
 * Returns all CARs linked to a specific ISO clause.
 *
 * @param {string|number} clauseId
 * @returns {Promise<Object[]>}
 */
export async function fetchCarsForClause(clauseId, actorAuthId = null) {
  let callerSiteId = null
  if (actorAuthId) {
    const profile = await getUserProfileByAuthId(actorAuthId)
    if (profile && !isAdminRole(profile.role_name) && profile.site_id) {
      callerSiteId = profile.site_id
    }
  }

  const { data, error } = await supabase
    .from('car_clause_links')
    .select(`
      car_reports (
        id,
        reference_no,
        status,
        details_of_nonconformance,
        created_at,
        site_id
      )
    `)
    .eq('clause_id', clauseId)

  if (error) throw error

  return (data || [])
    .map(row => row.car_reports)
    .filter(car => {
      if (!car) return false
      if (String(car.status || '').toLowerCase() === 'deleted') return false
      if (callerSiteId && car.site_id && String(car.site_id) !== String(callerSiteId)) return false
      return true
    })
    .map(car => decryptFields(car, CAR_ENCRYPTED_FIELDS))
}

/**
 * Lists CAR reports (with encrypted narrative fields decrypted) for the frontend.
 * Supports filtering by status: 'all' (non-deleted), 'active' (open/non-closed/non-deleted),
 * 'closed', or 'deleted'. Enforces site scoping for non-administrators.
 */
export async function listCarReports({ status = 'all', limit = 500, summary = false, actorAuthId = null } = {}) {
  let callerSiteId = null
  if (actorAuthId) {
    const { profile, roleName } = await fetchUserRoleAndPermissions(actorAuthId)
    if (profile && !isAdminRole(roleName) && profile.site_id) {
      callerSiteId = profile.site_id
    }
  }

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 500, 1), 1000)
  const normalizedStatus = String(status || 'all').trim().toLowerCase()

  const buildQuery = (selectClause) => {
    let q = supabase.from('car_reports').select(selectClause)
    if (normalizedStatus === 'closed') {
      q = q.eq('status', 'closed')
    } else if (normalizedStatus === 'deleted') {
      q = q.eq('status', 'deleted')
    } else if (normalizedStatus === 'active') {
      q = q.neq('status', 'deleted').not('status', 'ilike', 'closed')
    } else {
      q = q.neq('status', 'deleted')
    }
    if (callerSiteId) {
      q = q.or(`site_id.eq.${callerSiteId},site_id.is.null`)
    }
    const orderCol = normalizedStatus === 'deleted' ? 'updated_at' : 'created_at'
    return q.order(orderCol, { ascending: false }).limit(safeLimit)
  }

  const selectSummary = [
    'id', 'reference_no', 'status', 'created_at', 'type_of_nonconformance',
    'others', 'product_material_name', 'control_no', 'details_of_nonconformance',
    'requesting_department', 'responsible_department', 'recipient', 'site_id'
  ].join(', ')

  const selectNoEmbedding = `${CAR_SELECT_NO_EMBEDDING}, audit_schedules(id, title, scheduled_date)`

  let res = await buildQuery(summary ? selectSummary : selectNoEmbedding)
  if (res.error) {
    res = await buildQuery('*, audit_schedules(id, title, scheduled_date)')
  }
  if (res.error) throw res.error

  const fieldsToDecrypt = summary ? ['details_of_nonconformance'] : CAR_ENCRYPTED_FIELDS
  return decryptRows(res.data || [], fieldsToDecrypt)
}

/**
 * Fetches a CAR report by its ID.
 *
 * @param {string|number} carId
 * @param {string|null} [actorAuthId=null]
 * @returns {Promise<Object|null>}
 */
export async function fetchCarReportById(carId, actorAuthId = null) {
  const { data, error } = await supabase
    .from('car_reports')
    .select(CAR_SELECT_NO_EMBEDDING)
    .eq('id', carId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  if (actorAuthId) {
    const { profile, roleName } = await fetchUserRoleAndPermissions(actorAuthId)
    if (profile && !isAdminRole(roleName) && profile.site_id && data.site_id && String(profile.site_id) !== String(data.site_id)) {
      const err = new Error('You do not have access to a CAR report from another site.')
      err.status = 403
      throw err
    }
  }

  return decryptFields(data, CAR_ENCRYPTED_FIELDS)
}

/**
 * Batch-fetches all CARs linked to a set of clause IDs.
 *
 * @param {Array<string|number>} clauseIds
 * @returns {Promise<Object>}
 */
export async function fetchLinkedCarsForClauses(clauseIds) {
  if (!clauseIds?.length) return {}

  const { data, error } = await supabase
    .from('car_clause_links')
    .select(`
      clause_id,
      car_reports (
        id,
        reference_no,
        status
      )
    `)
    .in('clause_id', clauseIds)

  if (error) throw error

  const map = {}
  for (const row of data || []) {
    if (!row.car_reports) continue
    if (String(row.car_reports.status || '').toLowerCase() === 'deleted') continue
    if (!map[row.clause_id]) map[row.clause_id] = []
    map[row.clause_id].push(row.car_reports)
  }
  return map
}

/**
 * Soft deletes a CAR report by moving it to the Recycle Bin (`status = 'deleted'`).
 * Preserves clause links so the report can be restored intact from DCC > Recycle Bin.
 *
 * @param {Object} params
 * @param {string|number} params.carId
 * @param {string} params.actorAuthId
 * @returns {Promise<{data: Object}>}
 */
export async function softDeleteCarReport({ carId, actorAuthId }) {
  const { data: existing, error: findErr } = await supabase
    .from('car_reports')
    .select('id, site_id')
    .eq('id', carId)
    .maybeSingle()

  if (findErr) throw findErr
  if (!existing) {
    const err = new Error('CAR report not found.')
    err.status = 404
    throw err
  }

  await assertSameSiteOrAdmin(actorAuthId, existing.site_id, 'delete CARs')

  const { data: rawData, error } = await supabase
    .from('car_reports')
    .update({
      status: 'deleted',
      updated_at: new Date().toISOString()
    })
    .eq('id', carId)
    .select(CAR_SELECT_NO_EMBEDDING)
    .maybeSingle()

  if (error) throw error
  const data = decryptFields(rawData, CAR_ENCRYPTED_FIELDS)

  try {
    await writeAudit({
      level: 'audit',
      source: 'car_reports',
      action: 'car_soft_delete',
      userAuthId: actorAuthId,
      details: { id: carId, reference_no: data?.reference_no }
    })
  } catch (err) {
    console.warn('Failed to write audit log:', err.message || err)
  }

  return { data }
}

/**
 * Restores a soft-deleted CAR report from the DCC Recycle Bin back to its active status.
 *
 * @param {Object} params
 * @param {string|number} params.carId
 * @param {string} params.actorAuthId
 * @returns {Promise<{data: Object}>}
 */
export async function restoreCarReport({ carId, actorAuthId }) {
  const { data: existing, error: findErr } = await supabase
    .from('car_reports')
    .select(CAR_SELECT_NO_EMBEDDING)
    .eq('id', carId)
    .maybeSingle()

  if (findErr) throw findErr
  if (!existing) {
    const err = new Error('CAR report not found.')
    err.status = 404
    throw err
  }

  await assertSameSiteOrAdmin(actorAuthId, existing.site_id, 'restore CARs')

  if (String(existing.status || '').trim().toLowerCase() !== CAR_STATUS.DELETED) {
    const err = new Error('Only deleted CAR reports in the Recycle Bin can be restored.')
    err.status = 400
    throw err
  }

  const normalizedRating = String(existing.verification_rating || '').trim().toLowerCase()
  let restoredStatus = CAR_STATUS.OPEN
  if (existing.verification_date && existing.verified_by && normalizedRating !== 'ineffective') {
    restoredStatus = CAR_STATUS.CLOSED
  } else if (existing.capa_submitted_at || (existing.root_cause_analysis && existing.corrective_action)) {
    restoredStatus = CAR_STATUS.UNDER_VERIFICATION
  }

  const { data: rawData, error } = await supabase
    .from('car_reports')
    .update({
      status: restoredStatus,
      updated_at: new Date().toISOString()
    })
    .eq('id', carId)
    .select(CAR_SELECT_NO_EMBEDDING)
    .maybeSingle()

  if (error) throw error
  const data = decryptFields(rawData, CAR_ENCRYPTED_FIELDS)

  try {
    await writeAudit({
      level: 'audit',
      source: 'car_reports',
      action: 'car_restore',
      userAuthId: actorAuthId,
      details: { id: carId, reference_no: data?.reference_no, restored_status: restoredStatus }
    })
  } catch (err) {
    console.warn('Failed to write audit log:', err.message || err)
  }

  return { data }
}

/**
 * Permanently deletes a CAR report and its clause links from the Recycle Bin.
 *
 * @param {Object} params
 * @param {string|number} params.carId
 * @param {string} params.actorAuthId
 * @returns {Promise<{data: Object}>}
 */
export async function permanentDeleteCarReport({ carId, actorAuthId }) {
  const { data: existing, error: findErr } = await supabase
    .from('car_reports')
    .select('id, site_id')
    .eq('id', carId)
    .maybeSingle()

  if (findErr) throw findErr
  if (!existing) {
    const err = new Error('CAR report not found.')
    err.status = 404
    throw err
  }

  await assertSameSiteOrAdmin(actorAuthId, existing.site_id, 'permanently delete CARs')

  await supabase.from('car_clause_links').delete().eq('car_report_id', carId)

  const { data: rawData, error } = await supabase
    .from('car_reports')
    .delete()
    .eq('id', carId)
    .select(CAR_SELECT_NO_EMBEDDING)
    .maybeSingle()

  if (error) throw error
  const data = decryptFields(rawData, CAR_ENCRYPTED_FIELDS)

  try {
    await writeAudit({
      level: 'audit',
      source: 'car_reports',
      action: 'car_permanent_delete',
      userAuthId: actorAuthId,
      details: { id: carId, reference_no: data?.reference_no }
    })
  } catch (err) {
    console.warn('Failed to write audit log:', err.message || err)
  }

  return { data }
}

/**
 * Updates an existing CAR report and its clause links (supports partial updates).
 *
 * @param {Object} params
 * @param {string|number} params.carId
 * @param {Object} params.body
 * @param {string} params.actorAuthId
 * @returns {Promise<{data: Object}>}
 */
export async function updateCarReport({ carId, body = {}, actorAuthId }) {
  const { data: existingCar, error: existingErr } = await supabase
    .from('car_reports')
    .select('id, status, site_id')
    .eq('id', carId)
    .maybeSingle()

  if (existingErr) throw existingErr
  if (!existingCar) {
    const err = new Error('CAR report not found.')
    err.status = 404
    throw err
  }

  await assertSameSiteOrAdmin(actorAuthId, existingCar.site_id, 'edit CARs')

  if (String(existingCar.status || '').trim().toLowerCase() === CAR_STATUS.DELETED) {
    const err = new Error('Cannot edit a deleted CAR report. Restore it from the Recycle Bin first.')
    err.status = 400
    throw err
  }

  const payload = {}

  const stringOrNullKeys = [
    'requesting_department',
    'responsible_department',
    'requestor',
    'recipient',
    'reason_reissue',
    'others',
    'product_material_name',
    'model_type',
    'control_no',
    'details_of_nonconformance',
    'type_of_nonconformance',
    'root_cause_analysis',
    'corrective_action',
    'preventive_action',
  ]

  for (const key of stringOrNullKeys) {
    if (body[key] !== undefined) {
      payload[key] = body[key]
    }
  }

  const [resolvedType, resolvedProduct] = await Promise.all([
    body.type_of_nonconformance !== undefined
      ? upsertNonConformanceType(body.type_of_nonconformance)
      : Promise.resolve(undefined),
    body.product_material_name !== undefined
      ? upsertProductMaterialName(body.product_material_name)
      : Promise.resolve(undefined),
  ])

  // Support camelCase aliases from client payloads
  if (body.rootCauseAnalysis !== undefined && payload.root_cause_analysis === undefined) {
    payload.root_cause_analysis = body.rootCauseAnalysis
  }
  if (body.correctiveAction !== undefined && payload.corrective_action === undefined) {
    payload.corrective_action = body.correctiveAction
  }
  if (body.preventiveAction !== undefined && payload.preventive_action === undefined) {
    payload.preventive_action = body.preventiveAction
  }
  if (body.targetVerificationDate !== undefined && body.target_verification_date === undefined) {
    payload.target_verification_date = body.targetVerificationDate || null
  }

  if (body.type_of_nonconformance !== undefined) {
    payload.type_of_nonconformance = resolvedType
  }

  if (body.product_material_name !== undefined) {
    payload.product_material_name = resolvedProduct
  }

  const dateKeys = ['date', 'request_date', 'target_verification_date']
  for (const key of dateKeys) {
    if (body[key] !== undefined) {
      payload[key] = body[key] ? body[key] : null
    }
  }

  const booleanKeys = [
    'no_reply',
    're_corrective_action',
  ]

  for (const key of booleanKeys) {
    if (body[key] !== undefined) {
      payload[key] = Boolean(body[key])
    }
  }

  if (body.affected_quantity !== undefined) {
    payload.affected_quantity = parseOptionalInt(body.affected_quantity)
  }

  // If CAPA plan is provided on an open CAR, transition to under_verification
  if (payload.root_cause_analysis && payload.corrective_action && payload.preventive_action) {
    if (existingCar && String(existingCar.status || '').toLowerCase() === CAR_STATUS.OPEN) {
      payload.status = CAR_STATUS.UNDER_VERIFICATION
      payload.capa_submitted_at = new Date().toISOString()
    }
  }

  let data = null
  if (Object.keys(payload).length > 0) {
    const encryptedPayload = encryptFields(payload, CAR_ENCRYPTED_FIELDS)
    const { data: updated, error } = await supabase
      .from('car_reports')
      .update(encryptedPayload)
      .eq('id', carId)
      .select(CAR_SELECT_NO_EMBEDDING)
      .maybeSingle()

    if (error) throw error
    data = decryptFields(updated, CAR_ENCRYPTED_FIELDS)
  } else {
    data = await fetchCarReportById(carId)
  }

  const { clause_ids } = body || {}
  if (Array.isArray(clause_ids)) {
    await supabase.from('car_clause_links').delete().eq('car_report_id', carId)

    const linkRows = clause_ids
      .map(cid => String(cid).trim())
      .filter(cid => cid.length > 0)
      .map(cid => ({ car_report_id: carId, clause_id: cid }))

    if (linkRows.length > 0) {
      const { error: linkError } = await supabase
        .from('car_clause_links')
        .insert(linkRows)

      if (linkError) {
        console.warn('[carService] Failed to insert car_clause_links during update:', linkError.message)
      }
    }
  }

  try {
    const { writeAudit } = await import('../../lib/audit.js')
    await writeAudit({
      level: 'audit',
      source: 'car_reports',
      action: 'car_update',
      userAuthId: actorAuthId,
      details: { id: carId, reference_no: data?.reference_no }
    })
  } catch (err) {
    console.warn('Failed to write audit log:', err.message || err)
  }

  if (data && String(data.status || '').toLowerCase() === CAR_STATUS.CLOSED) {
    autoPromoteCarToCaseRepository(data).catch((err) => {
      console.warn('[carService] Failed to auto-promote CAR to case repository on update:', err.message || err)
    })
  }

  return { data }
}

function parseStarRatingValue(val) {
  if (val === null || val === undefined || val === '') return null
  const num = Number(val)
  if (Number.isFinite(num) && num >= 1 && num <= 5) return Math.round(num)
  const norm = String(val).trim().toLowerCase()
  if (norm === 'excellent') return 5
  if (norm === 'good') return 4
  if (norm === 'ok' || norm === 'fair') return 3
  if (norm === 'poor') return 2
  if (norm === 'very poor') return 1
  return null
}

/**
 * Resolves role names for a list of rating rows [{ rating, user_auth_id }]
 * and computes a role-weighted Bayesian effectiveness score (0.0 to 1.0).
 */
async function computeCarEffectivenessFromRatings(ratingRows = [], fallbackVoeStarRating = null) {
  const { computeBayesianEffectivenessScore } = await import('../../utils/cbr.js')
  if (!Array.isArray(ratingRows) || ratingRows.length === 0) {
    if (fallbackVoeStarRating) {
      return computeBayesianEffectivenessScore([{ rating: fallbackVoeStarRating, role_name: 'qa officer' }])
    }
    return computeBayesianEffectivenessScore([])
  }

  const authIds = [...new Set(ratingRows.map(r => r.user_auth_id).filter(Boolean))]
  const roleByAuthId = {}

  if (authIds.length > 0) {
    const { data: users } = await supabase
      .from('users')
      .select('auth_id, roles(role_name), positions(roles(role_name))')
      .in('auth_id', authIds)

    for (const u of users || []) {
      const rName = u.roles?.role_name || u.positions?.roles?.role_name || 'user'
      if (u.auth_id) roleByAuthId[u.auth_id] = rName
    }
  }

  const ratingsWithRoles = ratingRows.map(r => ({
    rating: Number(r.rating || 0),
    role_name: roleByAuthId[r.user_auth_id] || 'user'
  }))

  return computeBayesianEffectivenessScore(ratingsWithRoles)
}

/**
 * Automatically promotes a closed CAR report into the `car_case_repository`
 * for Case-Based Reasoning (CBR) retrieval and vector similarity search.
 *
 * @param {Object} car - The closed CAR report record.
 */
export async function autoPromoteCarToCaseRepository(car) {
  if (!car || !car.id) return null
  const details = String(car.details_of_nonconformance || '').trim()
  if (!details) return null

  try {
    const apiKey = process.env.GEMINI_API_KEY
    let embedding = null
    if (apiKey) {
      const { generateEmbedding } = await import('../../utils/cbr.js')
      const compositeCaseText = [
        details,
        car.root_cause_analysis ? `Root Cause Analysis: ${String(car.root_cause_analysis).trim()}` : ''
      ].filter(Boolean).join('\n')
      embedding = await generateEmbedding(compositeCaseText, apiKey)
    }

    const { normalizeCarCategory } = await import('../ai/suggestionService.js')
    const issueCategory = normalizeCarCategory(car.type_of_nonconformance) || normalizeText(car.type_of_nonconformance) || 'general'
    const mappedVoeRating = parseStarRatingValue(car.verification_rating)

    const { data: ratingRows } = await supabase
      .from('report_ratings')
      .select('rating, user_auth_id')
      .eq('report_type', 'CAR')
      .eq('report_id', car.id)

    const effectivenessScore = await computeCarEffectivenessFromRatings(ratingRows || [], mappedVoeRating)

    const record = {
      car_id: car.id,
      reference_no: car.reference_no,
      details_of_nonconformance: details,
      root_cause_analysis: car.root_cause_analysis || null,
      corrective_action: car.corrective_action || 'No corrective action recorded',
      preventive_action: car.preventive_action || null,
      issue_category: issueCategory,
      requesting_department: car.requesting_department || null,
      responsible_department: car.responsible_department || null,
      product_material_name: car.product_material_name || null,
      effectiveness_score: effectivenessScore,
      embedding: embedding ? `[${embedding.join(',')}]` : null
    }

    const { data: existing } = await supabase
      .from('car_case_repository')
      .select('id')
      .eq('car_id', car.id)
      .maybeSingle()

    if (existing) {
      await supabase
        .from('car_case_repository')
        .update(record)
        .eq('id', existing.id)
    } else {
      await supabase
        .from('car_case_repository')
        .insert([record])
    }
  } catch (err) {
    console.warn('[carService] autoPromoteCarToCaseRepository warning:', err.message || err)
  }
}

/**
 * Allows any user with access to rate a closed CAR report (1-5 stars),
 * computes visible Average = (Sum of Ratings) / (Number of Raters), and updates
 * `car_reports` and `car_case_repository.effectiveness_score` using role-weighted Bayesian smoothing.
 */
export async function rateCarReport({ carId, rating, actorAuthId }) {
  const parsedRating = parseStarRatingValue(rating)
  if (!parsedRating) {
    const err = new Error('Rating must be between 1 and 5 stars.')
    err.status = 400
    throw err
  }

  const { data: existing, error: findError } = await supabase
    .from('car_reports')
    .select('id, reference_no, status, site_id')
    .eq('id', carId)
    .maybeSingle()

  if (findError) throw findError
  if (!existing) {
    const err = new Error('CAR report not found.')
    err.status = 404
    throw err
  }

  await assertSameSiteOrAdmin(actorAuthId, existing.site_id, 'rate CARs')

  if (String(existing.status || '').toLowerCase() !== CAR_STATUS.CLOSED) {
    const err = new Error('Only closed CAR reports can be rated.')
    err.status = 400
    throw err
  }

  const { error: upsertErr } = await supabase
    .from('report_ratings')
    .upsert(
      [{
        report_type: 'CAR',
        report_id: Number(carId),
        user_auth_id: actorAuthId,
        rating: parsedRating,
        updated_at: new Date().toISOString()
      }],
      { onConflict: 'report_type,report_id,user_auth_id' }
    )

  if (upsertErr) throw upsertErr

  const { data: allRatings, error: fetchErr } = await supabase
    .from('report_ratings')
    .select('rating, user_auth_id')
    .eq('report_type', 'CAR')
    .eq('report_id', Number(carId))

  if (fetchErr) throw fetchErr

  const ratingsCount = (allRatings || []).length
  const sumRatings = (allRatings || []).reduce((acc, r) => acc + Number(r.rating || 0), 0)
  const averageRating = ratingsCount > 0 ? Number((sumRatings / ratingsCount).toFixed(2)) : parsedRating
  const effectivenessScore = await computeCarEffectivenessFromRatings(allRatings || [])

  // Update summary columns on car_reports (ignore error if migration 036 columns not yet added)
  await supabase
    .from('car_reports')
    .update({
      average_rating: averageRating,
      ratings_count: ratingsCount
    })
    .eq('id', Number(carId))

  // Update effectiveness_score in car_case_repository
  await supabase
    .from('car_case_repository')
    .update({ effectiveness_score: effectivenessScore })
    .eq('car_id', Number(carId))

  return {
    data: {
      car_id: Number(carId),
      my_rating: parsedRating,
      average_rating: averageRating,
      ratings_count: ratingsCount,
      effectiveness_score: effectivenessScore
    }
  }
}
