import { supabase } from '../../lib/supabase.js'
import { fetchUserRoleAndPermissions, resolveEffectivePermissions } from '../../middlewares/roleMiddleware.js'
import logger from '../../utils/logger.js'
import { sendQddrClosedEmail } from '../system/emailService.js'
import { encryptFields, decryptFields, decryptRows, QDDR_ENCRYPTED_FIELDS } from '../../utils/crypto.js'

const QDDR_COLUMNS_LIST = [
  'id', 'reference_no', 'location', 'date', 'time', 'trucker_broker',
  'plate_number', 'container_number', 'po_reference', 'drwb_number',
  'brand_supplier', 'material_description', 'material_code',
  'batch_code_su_number', 'evidence_urls', 'holes_punctures',
  'deformed_torn', 'open_carton', 'crushed_dented', 'wet_leaked',
  'stain_graffiti', 'bulging', 'improper_stretch_wrapping',
  'wrong_no_batchcode', 'opened_seal', 'no_label_broken_label',
  'short_pack', 'excess_shipment', 'documentation_error',
  'picking_discrepancy', 'others', 'qty', 'reason_of_discrepancy',
  'corrective_action', 'preventive_action', 'reported_by', 'approved_by',
  'noted_by', 'leader', 'status', 'created_at', 'updated_at', 'site_id',
  'trend_cluster_id', 'average_rating', 'ratings_count'
]
const QDDR_SELECT_NO_EMBEDDING = QDDR_COLUMNS_LIST.join(', ')
const QDDR_SELECT_NO_EMBEDDING_NO_EVIDENCE = QDDR_COLUMNS_LIST.filter((c) => c !== 'evidence_urls').join(', ')

function parseOptionalInt(val) {
  if (val === null || val === undefined || String(val).trim() === '') return null
  const num = Number(val)
  return Number.isFinite(num) ? Math.trunc(num) : null
}

function isAdminRole(roleName) {
  const norm = String(roleName || '').trim().toLowerCase()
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

async function getCallerQddrProfile(actorAuthId) {
  if (!actorAuthId) return null
  const { profile, roleName, permissions } = await fetchUserRoleAndPermissions(actorAuthId)
  if (!profile) return null

  const effectivePerms = resolveEffectivePermissions(roleName || '', permissions)
  return {
    id: profile.id,
    auth_id: profile.auth_id,
    site_id: profile.site_id || null,
    role_name: roleName || '',
    rights: Array.isArray(effectivePerms?.rights) ? effectivePerms.rights : []
  }
}

function buildQddrReferenceNumber(recordsOrLatestRef) {
  if (Array.isArray(recordsOrLatestRef)) {
    let maxSeq = 0
    for (const r of recordsOrLatestRef) {
      const match = String(r?.reference_no || '').match(/^QDDR-(\d+)$/i)
      if (match) {
        const seq = parseInt(match[1], 10)
        if (seq > maxSeq) maxSeq = seq
      }
    }
    return maxSeq
  }
  const match = String(recordsOrLatestRef || '').match(/^QDDR-(\d+)$/i)
  if (!match) return 0
  return Number(match[1]) || 0
}

let cachedUsersDirectory = null
let cachedUsersDirectoryExpiresAt = 0
let inFlightUsersDirectoryPromise = null

async function getAllUsersForNameMatch() {
  const now = Date.now()
  if (cachedUsersDirectory && now < cachedUsersDirectoryExpiresAt) {
    return cachedUsersDirectory
  }
  if (inFlightUsersDirectoryPromise) {
    return inFlightUsersDirectoryPromise
  }

  inFlightUsersDirectoryPromise = (async () => {
    try {
      const { data: allUsers } = await supabase
        .from('users')
        .select('id, user_name, first_name, last_name')
      if (Array.isArray(allUsers)) {
        cachedUsersDirectory = allUsers
        cachedUsersDirectoryExpiresAt = Date.now() + 30000
      }
      return allUsers || []
    } finally {
      inFlightUsersDirectoryPromise = null
    }
  })()

  return inFlightUsersDirectoryPromise
}

export async function findUserIdByName(name) {
  if (name === null || name === undefined || String(name).trim() === '') return null

  const trimmed = String(name).trim()
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed)
  }

  // SearchableDropdown labels look like "Name — Role" or "Name - Role"
  const cleanName = trimmed.split(/\s*[—–-]\s*/)[0].trim()
  if (!cleanName) return null

  const { data, error } = await supabase
    .from('users')
    .select('id')
    .ilike('user_name', cleanName)
    .limit(1)
    .maybeSingle()

  if (!error && data?.id) {
    return data.id
  }

  // Fallback: match against first_name + last_name or user_name case-insensitively
  const allUsers = await getAllUsersForNameMatch()

  const lowerTarget = cleanName.toLowerCase()
  const matched = (allUsers || []).find((u) => {
    const fullName = `${u.first_name || ''} ${u.last_name || ''}`.trim().toLowerCase()
    const userName = String(u.user_name || '').trim().toLowerCase()
    return fullName === lowerTarget || userName === lowerTarget
  })

  return matched?.id || null
}

/**
 * Strips trailing "(Exp: ...)" from a QDDR material_description and upserts
 * the clean product/material name into `public.products` if not already present.
 */
async function upsertCleanProductFromQddrDescription(rawDesc) {
  const raw = String(rawDesc || '').trim()
  if (!raw) return
  const cleanName = raw.replace(/\s*\(\s*exp\s*:?.*?\)\s*$/i, '').trim()
  if (!cleanName) return

  try {
    const { data: existing } = await supabase
      .from('products')
      .select('id, product_name')
      .ilike('product_name', cleanName)
      .maybeSingle()

    if (!existing) {
      await supabase
        .from('products')
        .upsert([{ product_name: cleanName }], { onConflict: 'product_name', ignoreDuplicates: true })
    }
  } catch (err) {
    logger.warn(`[qddrService] Failed to upsert clean product from material_description: ${err?.message || err}`)
  }
}

/**
 * Creates a new QDDR report.
 * @param {Object} params - The parameters for creating a QDDR report.
 * @param {Object} params.body - The report data payload.
 * @param {string} params.reportedByAuthId - The auth ID of the user creating the report.
 * @returns {Promise<{data: Object}>} The created QDDR report data.
 */
/**
 * Lists QDDR reports (with encrypted narrative fields decrypted) for the frontend.
 * Supports status: 'all' (non-deleted), 'active' (non-closed & non-deleted), 'closed', or 'deleted'.
 */
export async function listQddrReports({ status = 'all', limit = 500, summary = false, actorAuthId = null } = {}) {
  let callerSiteId = null
  if (actorAuthId) {
    const caller = await getCallerQddrProfile(actorAuthId)
    if (caller && !isAdminRole(caller.role_name) && caller.site_id) {
      callerSiteId = caller.site_id
    }
  }

  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 500, 1), 1000)
  const normalizedStatus = String(status || 'all').trim().toLowerCase()

  const buildQuery = (selectClause) => {
    let q = supabase.from('qddr_reports').select(selectClause)
    if (normalizedStatus === 'closed') {
      q = q.ilike('status', 'closed')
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
    'id', 'reference_no', 'status', 'created_at', 'material_description', 'qty',
    'reason_of_discrepancy', 'location', 'crushed_dented', 'holes_punctures',
    'wet_leaked', 'open_carton', 'deformed_torn', 'opened_seal',
    'no_label_broken_label', 'site_id'
  ].join(', ')

  const selectNoEmbedding = QDDR_SELECT_NO_EMBEDDING

  let res = await buildQuery(summary ? selectSummary : selectNoEmbedding)
  if (res.error) {
    res = await buildQuery('*')
  }
  if (res.error) throw res.error

  const fieldsToDecrypt = summary ? ['reason_of_discrepancy'] : QDDR_ENCRYPTED_FIELDS
  return decryptRows(res.data || [], fieldsToDecrypt)
}

export async function createQddrReport({ body, reportedByAuthId }) {
  const {
    location,
    date,
    time,
    trucker_broker,
    plate_number,
    container_number,
    po_reference,
    drwb_number,
    brand_supplier,
    material_description,
    material_code,
    batch_code_su_number,
    evidence_urls,
    holes_punctures,
    deformed_torn,
    open_carton,
    crushed_dented,
    wet_leaked,
    stain_graffiti,
    bulging,
    improper_stretch_wrapping,
    wrong_no_batchcode,
    opened_seal,
    no_label_broken_label,
    short_pack,
    excess_shipment,
    documentation_error,
    picking_discrepancy,
    others,
    qty,
    reason_of_discrepancy,
    corrective_action,
    preventive_action,
    approved_by,
    noted_by,
    leader
  } = body || {}

  const getNextRef = async () => {
    if (typeof supabase.rpc === 'function') {
      const { data: rpcRef, error: rpcErr } = await supabase.rpc('next_report_reference', {
        p_type: 'QDDR',
      })
      if (!rpcErr && rpcRef) return rpcRef
    }

    const { data: records, error: latestError } = await supabase
      .from('qddr_reports')
      .select('reference_no')
      .ilike('reference_no', 'QDDR-%')
      .order('id', { ascending: false })
      .limit(1000)

    if (latestError) {
      const customErr = new Error(`Database error getting latest QDDR ref: ${latestError.message}`)
      customErr.status = 500
      throw customErr
    }

    const maxSeq = buildQddrReferenceNumber(records || [])
    return `QDDR-${String(maxSeq + 1).padStart(3, '0')}`
  }

  const [
    { data: reporter, error: reporterError },
    approvedById,
    notedById,
    leaderId,
    _upsertedProd,
    initialReferenceNo
  ] = await Promise.all([
    supabase
      .from('users')
      .select('id, site_id')
      .eq('auth_id', reportedByAuthId)
      .maybeSingle(),
    findUserIdByName(approved_by),
    findUserIdByName(noted_by),
    findUserIdByName(leader),
    upsertCleanProductFromQddrDescription(material_description),
    getNextRef()
  ])

  if (reporterError) throw reporterError
  if (!reporter) throw Object.assign(new Error('Reporter profile not found.'), { status: 404 })

  let generatedReferenceNo = initialReferenceNo
  let data = null
  let error = null

  const now = new Date()
  const resolvedDate = date || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const resolvedTime = time || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`

  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) {
      generatedReferenceNo = await getNextRef()
    }

    const payload = {
      reference_no: generatedReferenceNo,
      location,
      date: resolvedDate,
      time: resolvedTime,
      trucker_broker,
      plate_number,
      container_number,
      po_reference,
      drwb_number,
      brand_supplier,
      material_description,
      material_code,
      batch_code_su_number,
      evidence_urls: Array.isArray(evidence_urls) ? evidence_urls : [],
      holes_punctures: Boolean(holes_punctures),
      deformed_torn: Boolean(deformed_torn),
      open_carton: Boolean(open_carton),
      crushed_dented: Boolean(crushed_dented),
      wet_leaked: Boolean(wet_leaked),
      stain_graffiti: Boolean(stain_graffiti),
      bulging: Boolean(bulging),
      improper_stretch_wrapping: Boolean(improper_stretch_wrapping),
      wrong_no_batchcode: Boolean(wrong_no_batchcode),
      opened_seal: Boolean(opened_seal),
      no_label_broken_label: Boolean(no_label_broken_label),
      short_pack: Boolean(short_pack),
      excess_shipment: Boolean(excess_shipment),
      documentation_error: Boolean(documentation_error),
      picking_discrepancy: Boolean(picking_discrepancy),
      others,
      qty: parseOptionalInt(qty),
      reason_of_discrepancy,
      corrective_action,
      preventive_action,
      reported_by: reporter.id,
      approved_by: approvedById,
      noted_by: notedById,
      leader: leaderId,
      status: 'open',
      site_id: reporter.site_id || null
    }

    const encryptedPayload = encryptFields(payload, QDDR_ENCRYPTED_FIELDS)
    let res = await supabase.from('qddr_reports').insert(encryptedPayload).select(QDDR_SELECT_NO_EMBEDDING).maybeSingle()
    if (res.error && /evidence_urls/i.test(res.error.message || '')) {
      const { evidence_urls: _eu, ...fallbackPayload } = encryptedPayload
      res = await supabase.from('qddr_reports').insert(fallbackPayload).select(QDDR_SELECT_NO_EMBEDDING_NO_EVIDENCE).maybeSingle()
    }
    if (!res.error) {
      data = decryptFields(res.data, QDDR_ENCRYPTED_FIELDS)
      error = null
      break
    }
    error = res.error
    if (res.error.code !== '23505') break
  }

  if (error) {
    const customErr = new Error(`Database error creating QDDR: ${error.message}`)
    customErr.status = 500
    throw customErr
  }

  if (data?.id) {
    import('../ai/trendClusteringService.js').then(m => {
      m.analyzeAndClusterQddrReportInBackground(data.id)
    }).catch(err => {
      console.warn('[qddrService] Failed to trigger QDDR trend clustering:', err.message)
    })
  }

  return { data }
}

/**
 * Automatically notifies all active Inventory Manager users via in-app notification and email when a QDDR is closed.
 * @param {Object} qddr - The closed QDDR report record.
 */
export async function notifyInventoryManagersOnQddrClosed(qddr) {
  try {
    const { data: users, error } = await supabase
      .from('users')
      .select('id, email, first_name, last_name, user_name, status, site_id, roles(role_name), positions(position_name)')

    if (error) {
      logger.error('[qddrService] Failed to fetch users for Inventory Manager notifications:', error)
      return
    }

    const inventoryManagers = (users || []).filter((user) => {
      if (user.status && String(user.status).trim().toUpperCase() !== 'ACTIVE') return false
      if (qddr?.site_id && user.site_id && String(user.site_id) !== String(qddr.site_id)) return false
      const roleName = String(user.roles?.role_name || '').trim().toLowerCase()
      const positionName = String(user.positions?.position_name || '').trim().toLowerCase()
      return roleName === 'inventory manager' || positionName === 'inventory manager'
    })

    if (inventoryManagers.length === 0) {
      logger.info('[qddrService] No active Inventory Manager users found to notify for closed QDDR.')
      return
    }

    const refNo = qddr.reference_no || `QDDR #${qddr.id}`
    const title = `QDDR Closed: ${refNo}`
    const message = `Heads up: Quality Defect & Deviation Report ${refNo} has been closed. Please check the system to review the new document.`

    // In-app notifications
    const notificationRows = inventoryManagers.map((im) => ({
      user_id: im.id,
      title,
      message,
      type: 'info',
      is_read: false,
    }))

    const { error: notifError } = await supabase.from('notifications').insert(notificationRows)
    if (notifError) {
      logger.warn('[qddrService] Failed to insert in-app notifications for Inventory Managers:', notifError.message)
    }

    // Email dispatch via SMTP
    for (const im of inventoryManagers) {
      if (!im.email) continue
      const displayName = `${im.first_name || ''} ${im.last_name || ''}`.trim() || im.user_name || 'Inventory Manager'
      await sendQddrClosedEmail({
        toEmail: im.email,
        qddr,
        displayName,
      }).catch((emailErr) => {
        logger.error(`[qddrService] Failed to send QDDR closed email to ${im.email}:`, emailErr.message)
      })
    }

    logger.info(`[qddrService] Successfully notified ${inventoryManagers.length} Inventory Manager(s) for closed QDDR ${refNo}.`)
  } catch (err) {
    logger.error('[qddrService] Error in notifyInventoryManagersOnQddrClosed:', err.message)
  }
}

/**
 * Updates specific fields of an existing QDDR report.
 * @param {Object} params - The parameters for updating a QDDR report.
 * @param {number|string} params.id - The ID of the QDDR report.
 * @param {Object} params.body - The fields to update.
 * @returns {Promise<{data: Object}>} The updated QDDR report data.
 */
export async function updateQddrReport({ id, body, actorAuthId }) {
  const { data: existing, error: findError } = await supabase
    .from('qddr_reports')
    .select('id, reference_no, status, reported_by, leader, approved_by, noted_by, site_id')
    .eq('id', id)
    .maybeSingle()

  if (findError) throw findError
  if (!existing) {
    const err = new Error('QDDR report not found')
    err.status = 404
    throw err
  }

  const caller = await getCallerQddrProfile(actorAuthId)
  if (caller && !isAdminRole(caller.role_name) && caller.site_id && existing.site_id && String(caller.site_id) !== String(existing.site_id)) {
    const err = new Error('You can only update QDDRs belonging to your assigned site.')
    err.status = 403
    throw err
  }

  const {
    material_description,
    reason_of_discrepancy,
    corrective_action,
    preventive_action,
    approved_by,
    noted_by,
    leader,
    status
  } = body || {}

  const requestedStatus = (status !== undefined && status !== null && String(status).trim() !== '')
    ? String(status).trim().toLowerCase()
    : undefined
  const currentStatus = String(existing.status || 'open').trim().toLowerCase()

  if (currentStatus === 'deleted') {
    const err = new Error('Cannot update a deleted QDDR report. Restore it from the Recycle Bin first.')
    err.status = 400
    throw err
  }

  if (requestedStatus !== undefined && !['open', 'closed'].includes(requestedStatus)) {
    const err = new Error('Invalid QDDR status. Only "open" or "closed" are permitted.')
    err.status = 400
    throw err
  }

  if (currentStatus === 'closed' && requestedStatus === 'open') {
    const err = new Error('Closed QDDR reports cannot be reopened.')
    err.status = 400
    throw err
  }

  if (requestedStatus === 'closed' && currentStatus !== 'closed' && caller) {
    const normalizedRole = String(caller.role_name || '').trim().toLowerCase()
    const canCloseQddr =
      isAdminRole(caller.role_name) ||
      ['qa officer', 'auditor', 'quality assurance', 'department manager'].includes(normalizedRole) ||
      caller.rights.includes('accept_decline_report')

    if (!canCloseQddr) {
      const err = new Error('Only authorized reviewers (QA Officer, Auditor, Department Manager, or Admin) can close a QDDR report.')
      err.status = 403
      throw err
    }
  }

  const [approvedById, notedById, leaderId] = await Promise.all([
    approved_by !== undefined ? findUserIdByName(approved_by) : Promise.resolve(undefined),
    noted_by !== undefined ? findUserIdByName(noted_by) : Promise.resolve(undefined),
    leader !== undefined ? findUserIdByName(leader) : Promise.resolve(undefined)
  ])

  const updates = {}
  if (material_description !== undefined) updates.material_description = material_description
  if (reason_of_discrepancy !== undefined) updates.reason_of_discrepancy = reason_of_discrepancy
  if (corrective_action !== undefined) updates.corrective_action = corrective_action
  if (preventive_action !== undefined) updates.preventive_action = preventive_action
  if (approved_by !== undefined) updates.approved_by = approvedById
  if (noted_by !== undefined) updates.noted_by = notedById
  if (leader !== undefined) updates.leader = leaderId
  if (requestedStatus !== undefined) updates.status = requestedStatus
  updates.updated_at = new Date().toISOString()

  const encryptedUpdates = encryptFields(updates, QDDR_ENCRYPTED_FIELDS)
  const { data: rawData, error } = await supabase
    .from('qddr_reports')
    .update(encryptedUpdates)
    .eq('id', id)
    .select(QDDR_SELECT_NO_EMBEDDING)
    .maybeSingle()

  if (error) {
    const customErr = new Error(`Database error updating QDDR: ${error.message}`)
    customErr.status = 500
    throw customErr
  }

  const data = decryptFields(rawData, QDDR_ENCRYPTED_FIELDS)

  if (requestedStatus === 'closed' && currentStatus !== 'closed' && data) {
    notifyInventoryManagersOnQddrClosed(data).catch((notifyErr) => {
      logger.error('[qddrService] Failed to notify inventory managers on QDDR closed:', notifyErr.message)
    })
    autoPromoteQddrToCaseRepository(data).catch((promoteErr) => {
      logger.warn('[qddrService] Failed to auto-promote QDDR to case repository:', promoteErr.message)
    })
    import('../integrations/integrationService.js')
      .then((m) => m.dispatchClosedQddrToInventoryIntegration(data))
      .catch((intErr) => {
        logger.warn('[qddrService] Failed to dispatch closed QDDR to inventory integration:', intErr.message)
      })
  }

  return { data }
}

/**
 * Soft deletes a QDDR report by moving it to the Recycle Bin (`status = 'deleted'`).
 * Preserves clause links so the report can be restored intact from DCC > Recycle Bin.
 * @param {Object} params - The parameters for deleting a QDDR report.
 * @param {number|string} params.id - The ID of the QDDR report to delete.
 * @param {string} params.actorAuthId - The auth ID of the user performing the deletion.
 * @returns {Promise<{data: Object}>} The soft-deleted QDDR report data.
 */
export async function softDeleteQddrReport({ id, actorAuthId }) {
  const { data: existing, error: findError } = await supabase
    .from('qddr_reports')
    .select('id, site_id, status')
    .eq('id', id)
    .maybeSingle()

  if (findError) throw findError
  if (!existing) {
    const err = new Error('QDDR report not found')
    err.status = 404
    throw err
  }

  const caller = await getCallerQddrProfile(actorAuthId)
  if (caller && !isAdminRole(caller.role_name) && caller.site_id && existing.site_id && String(caller.site_id) !== String(existing.site_id)) {
    const err = new Error('You can only delete QDDRs belonging to your assigned site.')
    err.status = 403
    throw err
  }

  const { data: rawData, error } = await supabase
    .from('qddr_reports')
    .update({
      status: 'deleted',
      updated_at: new Date().toISOString()
    })
    .eq('id', id)
    .select(QDDR_SELECT_NO_EMBEDDING)
    .maybeSingle()

  if (error) throw error
  const data = decryptFields(rawData, QDDR_ENCRYPTED_FIELDS)

  try {
    const { writeAudit } = await import('../../lib/audit.js')
    await writeAudit({
      level: 'audit',
      source: 'qddr_reports',
      action: 'qddr_soft_delete',
      userAuthId: actorAuthId,
      details: { id, reference_no: data?.reference_no }
    })
  } catch (err) {
    console.warn('Failed to write audit log:', err.message || err)
  }

  return { data }
}

/**
 * Restores a soft-deleted QDDR report from the DCC Recycle Bin back to active status.
 * @param {Object} params
 * @param {number|string} params.id
 * @param {string} params.actorAuthId
 * @returns {Promise<{data: Object}>}
 */
export async function restoreQddrReport({ id, actorAuthId }) {
  const { data: existing, error: findError } = await supabase
    .from('qddr_reports')
    .select('id, site_id, status')
    .eq('id', id)
    .maybeSingle()

  if (findError) throw findError
  if (!existing) {
    const err = new Error('QDDR report not found')
    err.status = 404
    throw err
  }

  if (String(existing.status || '').trim().toLowerCase() !== 'deleted') {
    const err = new Error('Only deleted QDDR reports in the Recycle Bin can be restored.')
    err.status = 400
    throw err
  }

  const caller = await getCallerQddrProfile(actorAuthId)
  if (caller && !isAdminRole(caller.role_name) && caller.site_id && existing.site_id && String(caller.site_id) !== String(existing.site_id)) {
    const err = new Error('You can only restore QDDRs belonging to your assigned site.')
    err.status = 403
    throw err
  }

  const { data: rawData, error } = await supabase
    .from('qddr_reports')
    .update({
      status: 'open',
      updated_at: new Date().toISOString()
    })
    .eq('id', id)
    .select(QDDR_SELECT_NO_EMBEDDING)
    .maybeSingle()

  if (error) throw error
  const data = decryptFields(rawData, QDDR_ENCRYPTED_FIELDS)

  try {
    const { writeAudit } = await import('../../lib/audit.js')
    await writeAudit({
      level: 'audit',
      source: 'qddr_reports',
      action: 'qddr_restore',
      userAuthId: actorAuthId,
      details: { id, reference_no: data?.reference_no }
    })
  } catch (err) {
    console.warn('Failed to write audit log:', err.message || err)
  }

  return { data }
}

/**
 * Permanently deletes a QDDR report and its associated clause links from the Recycle Bin.
 * @param {Object} params
 * @param {number|string} params.id
 * @param {string} params.actorAuthId
 * @returns {Promise<{data: Object}>}
 */
export async function permanentDeleteQddrReport({ id, actorAuthId }) {
  const { data: existing, error: findError } = await supabase
    .from('qddr_reports')
    .select('id, site_id, status')
    .eq('id', id)
    .maybeSingle()

  if (findError) throw findError
  if (!existing) {
    const err = new Error('QDDR report not found')
    err.status = 404
    throw err
  }

  if (String(existing.status || '').trim().toLowerCase() !== 'deleted') {
    const err = new Error('Only deleted QDDR reports in the Recycle Bin can be permanently deleted.')
    err.status = 400
    throw err
  }

  const caller = await getCallerQddrProfile(actorAuthId)
  if (caller && !isAdminRole(caller.role_name) && caller.site_id && existing.site_id && String(caller.site_id) !== String(existing.site_id)) {
    const err = new Error('You can only permanently delete QDDRs belonging to your assigned site.')
    err.status = 403
    throw err
  }

  const { data, error } = await supabase
    .from('qddr_reports')
    .delete()
    .eq('id', id)
    .select('id, reference_no')
    .maybeSingle()

  if (error) throw error

  try {
    const { writeAudit } = await import('../../lib/audit.js')
    await writeAudit({
      level: 'audit',
      source: 'qddr_reports',
      action: 'qddr_permanent_delete',
      userAuthId: actorAuthId,
      details: { id, reference_no: data?.reference_no }
    })
  } catch (err) {
    console.warn('Failed to write audit log:', err.message || err)
  }

  return { data }
}

/**
 * Fully edits an existing QDDR report (supports partial updates).
 * @param {Object} params - The parameters for editing a QDDR report.
 * @param {number|string} params.id - The ID of the QDDR report.
 * @param {Object} params.body - The report data payload.
 * @param {string} params.actorAuthId - The auth ID of the user performing the edit.
 * @returns {Promise<{data: Object}>} The updated QDDR report data.
 */
export async function editQddrReport({ id, body = {}, actorAuthId }) {
  const { data: existing, error: findError } = await supabase
    .from('qddr_reports')
    .select('id, site_id, status')
    .eq('id', id)
    .maybeSingle()

  if (findError) throw findError
  if (!existing) {
    const err = new Error('QDDR report not found')
    err.status = 404
    throw err
  }

  if (String(existing.status || '').trim().toLowerCase() === 'deleted') {
    const err = new Error('Deleted QDDR reports in the Recycle Bin cannot be edited. Restore the report first.')
    err.status = 400
    throw err
  }

  const caller = await getCallerQddrProfile(actorAuthId)
  if (caller && !isAdminRole(caller.role_name) && caller.site_id && existing.site_id && String(caller.site_id) !== String(existing.site_id)) {
    const err = new Error('You can only edit QDDRs belonging to your assigned site.')
    err.status = 403
    throw err
  }

  const payload = {}

  const stringKeys = [
    'location',
    'trucker_broker',
    'plate_number',
    'container_number',
    'po_reference',
    'drwb_number',
    'brand_supplier',
    'material_description',
    'material_code',
    'batch_code_su_number',
    'others',
    'reason_of_discrepancy',
    'corrective_action',
    'preventive_action',
  ]

  for (const key of stringKeys) {
    if (body[key] !== undefined) {
      payload[key] = body[key]
    }
  }

  if (body.date !== undefined) {
    payload.date = body.date ? body.date : null
  }
  if (body.time !== undefined) {
    payload.time = body.time ? body.time : null
  }
  if (body.evidence_urls !== undefined) {
    payload.evidence_urls = Array.isArray(body.evidence_urls) ? body.evidence_urls : []
  }
  if (body.qty !== undefined) {
    payload.qty = parseOptionalInt(body.qty)
  }

  const booleanKeys = [
    'holes_punctures',
    'deformed_torn',
    'open_carton',
    'crushed_dented',
    'wet_leaked',
    'stain_graffiti',
    'bulging',
    'improper_stretch_wrapping',
    'wrong_no_batchcode',
    'opened_seal',
    'no_label_broken_label',
    'short_pack',
    'excess_shipment',
    'documentation_error',
    'picking_discrepancy',
  ]

  for (const key of booleanKeys) {
    if (body[key] !== undefined) {
      payload[key] = Boolean(body[key])
    }
  }

  const [approvedById, notedById, leaderId] = await Promise.all([
    body.approved_by !== undefined ? findUserIdByName(body.approved_by) : Promise.resolve(undefined),
    body.noted_by !== undefined ? findUserIdByName(body.noted_by) : Promise.resolve(undefined),
    body.leader !== undefined ? findUserIdByName(body.leader) : Promise.resolve(undefined),
    body.material_description !== undefined
      ? upsertCleanProductFromQddrDescription(body.material_description)
      : Promise.resolve(),
  ])

  if (body.approved_by !== undefined) payload.approved_by = approvedById
  if (body.noted_by !== undefined) payload.noted_by = notedById
  if (body.leader !== undefined) payload.leader = leaderId

  let data = null
  if (Object.keys(payload).length > 0) {
    const encryptedPayload = encryptFields(payload, QDDR_ENCRYPTED_FIELDS)
    let { data: updated, error } = await supabase
      .from('qddr_reports')
      .update(encryptedPayload)
      .eq('id', id)
      .select(QDDR_SELECT_NO_EMBEDDING)
      .maybeSingle()

    if (error && /evidence_urls/i.test(error.message || '')) {
      const { evidence_urls: _eu, ...fallbackPayload } = encryptedPayload
      const retry = await supabase
        .from('qddr_reports')
        .update(fallbackPayload)
        .eq('id', id)
        .select(QDDR_SELECT_NO_EMBEDDING_NO_EVIDENCE)
        .maybeSingle()
      updated = retry.data
      error = retry.error
    }

    if (error) throw error
    data = decryptFields(updated, QDDR_ENCRYPTED_FIELDS)
  } else {
    const { data: current } = await supabase
      .from('qddr_reports')
      .select(QDDR_SELECT_NO_EMBEDDING)
      .eq('id', id)
      .maybeSingle()
    data = decryptFields(current, QDDR_ENCRYPTED_FIELDS)
  }

  try {
    const { writeAudit } = await import('../../lib/audit.js')
    await writeAudit({
      level: 'audit',
      source: 'qddr_reports',
      action: 'qddr_update',
      userAuthId: actorAuthId,
      details: { id, reference_no: data?.reference_no }
    })
  } catch (err) {
    console.warn('Failed to write audit log:', err.message || err)
  }

  if (data && String(data.status || '').toLowerCase() === 'closed') {
    autoPromoteQddrToCaseRepository(data).catch((promoteErr) => {
      logger.warn('[qddrService] Failed to auto-promote QDDR to case repository on edit:', promoteErr.message)
    })
  }

  return { data }
}

/**
 * Resolves role names for a list of rating rows [{ rating, user_auth_id }]
 * and computes a role-weighted Bayesian effectiveness score (0.0 to 1.0).
 */
async function computeQddrEffectivenessFromRatings(ratingRows = []) {
  const { computeBayesianEffectivenessScore } = await import('../../utils/cbr.js')
  if (!Array.isArray(ratingRows) || ratingRows.length === 0) {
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
 * Automatically promotes a closed QDDR report into the `qddr_case_repository`
 * for Case-Based Reasoning (CBR) retrieval and vector similarity search.
 *
 * @param {Object} qddr - The closed QDDR report record.
 */
export async function autoPromoteQddrToCaseRepository(qddr) {
  if (!qddr || !qddr.id) return null
  const discrepancy = String(qddr.reason_of_discrepancy || '').trim()
  if (!discrepancy) return null

  try {
    const defectCategories = []
    const boolKeys = [
      'holes_punctures', 'deformed_torn', 'open_carton', 'crushed_dented',
      'wet_leaked', 'stain_graffiti', 'bulging', 'improper_stretch_wrapping',
      'wrong_no_batchcode', 'opened_seal', 'no_label_broken_label',
      'short_pack', 'excess_shipment', 'documentation_error', 'picking_discrepancy'
    ]
    for (const k of boolKeys) {
      if (qddr[k]) defectCategories.push(k)
    }

    const apiKey = process.env.GEMINI_API_KEY
    let embedding = null
    if (apiKey) {
      const { generateEmbedding } = await import('../../utils/cbr.js')
      const compositeQddrText = `Material: ${qddr.material_description || ''}. Discrepancy Type: ${defectCategories.join(', ') || 'None'}. Reason: ${discrepancy}.`
      embedding = await generateEmbedding(compositeQddrText, apiKey)
    }

    const { data: ratingRows } = await supabase
      .from('report_ratings')
      .select('rating, user_auth_id')
      .eq('report_type', 'QDDR')
      .eq('report_id', qddr.id)

    const effectivenessScore = await computeQddrEffectivenessFromRatings(ratingRows || [])

    const record = {
      qddr_id: qddr.id,
      reference_no: qddr.reference_no,
      reason_of_discrepancy: discrepancy,
      material_description: qddr.material_description || null,
      defect_categories: defectCategories,
      corrective_action: qddr.corrective_action || 'Approved for disposal',
      preventive_action: qddr.preventive_action || null,
      disposal_approved: true,
      effectiveness_score: effectivenessScore,
      embedding: embedding ? `[${embedding.join(',')}]` : null
    }

    const { data: existing } = await supabase
      .from('qddr_case_repository')
      .select('id')
      .eq('qddr_id', qddr.id)
      .maybeSingle()

    if (existing) {
      await supabase
        .from('qddr_case_repository')
        .update(record)
        .eq('id', existing.id)
    } else {
      await supabase
        .from('qddr_case_repository')
        .insert([record])
    }
  } catch (err) {
    logger.warn('[qddrService] autoPromoteQddrToCaseRepository warning:', err.message)
  }
}

/**
 * Allows any user with access to rate a closed QDDR report (1-5 stars),
 * computes visible Average = (Sum of Ratings) / (Number of Raters), and updates
 * `qddr_reports` and `qddr_case_repository.effectiveness_score` using role-weighted Bayesian smoothing.
 */
export async function rateQddrReport({ qddrId, rating, actorAuthId }) {
  const num = Number(rating)
  const parsedRating = Number.isFinite(num) && num >= 1 && num <= 5 ? Math.round(num) : null
  if (!parsedRating) {
    const err = new Error('Rating must be between 1 and 5 stars.')
    err.status = 400
    throw err
  }

  const { data: existing, error: findError } = await supabase
    .from('qddr_reports')
    .select('id, reference_no, status, site_id')
    .eq('id', qddrId)
    .maybeSingle()

  if (findError) throw findError
  if (!existing) {
    const err = new Error('QDDR report not found.')
    err.status = 404
    throw err
  }

  const caller = await getCallerQddrProfile(actorAuthId)
  if (caller && !isAdminRole(caller.role_name) && caller.site_id && existing.site_id && String(caller.site_id) !== String(existing.site_id)) {
    const err = new Error('You can only rate QDDRs belonging to your assigned site.')
    err.status = 403
    throw err
  }

  if (String(existing.status || '').toLowerCase() !== 'closed') {
    const err = new Error('Only closed QDDR reports can be rated.')
    err.status = 400
    throw err
  }

  const { error: upsertErr } = await supabase
    .from('report_ratings')
    .upsert(
      [{
        report_type: 'QDDR',
        report_id: Number(qddrId),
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
    .eq('report_type', 'QDDR')
    .eq('report_id', Number(qddrId))

  if (fetchErr) throw fetchErr

  const ratingsCount = (allRatings || []).length
  const sumRatings = (allRatings || []).reduce((acc, r) => acc + Number(r.rating || 0), 0)
  const averageRating = ratingsCount > 0 ? Number((sumRatings / ratingsCount).toFixed(2)) : parsedRating
  const effectivenessScore = await computeQddrEffectivenessFromRatings(allRatings || [])

  await supabase
    .from('qddr_reports')
    .update({
      average_rating: averageRating,
      ratings_count: ratingsCount
    })
    .eq('id', Number(qddrId))

  await supabase
    .from('qddr_case_repository')
    .update({ effectiveness_score: effectivenessScore })
    .eq('qddr_id', Number(qddrId))

  return {
    data: {
      qddr_id: Number(qddrId),
      my_rating: parsedRating,
      average_rating: averageRating,
      ratings_count: ratingsCount,
      effectiveness_score: effectivenessScore
    }
  }
}
