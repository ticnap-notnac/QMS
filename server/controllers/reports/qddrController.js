import { getRequestActor } from '../../lib/requestUtils.js'
import { writeAudit } from '../../lib/audit.js'
import { QDDR_ENCRYPTED_FIELDS } from '../../utils/crypto.js'
import { fetchUserRoleAndPermissions } from '../../middlewares/roleMiddleware.js'
import { isAdminRole } from '../../utils/roleUtils.js'
import { createQddrReport, listQddrReports, updateQddrReport, rateQddrReport } from '../../services/reports/qddrService.js'
import { safeCreateNotificationsForRoles } from '../../lib/notificationHelper.js'

export async function listQddrs(req, res, next) {
  const actorAuthId = getRequestActor(req)
  const { status, limit, summary } = req.query || {}
  const isSummary = summary === 'true' || summary === '1'
  try {
    const data = await listQddrReports({ status, limit, summary: isSummary, actorAuthId })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function createQddr(req, res, next) {
  const reportedByAuthId = getRequestActor(req)
  if (!reportedByAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })

  try {
    const { data } = await createQddrReport({ body: req.body, reportedByAuthId })
    await writeAudit({
      level: 'audit',
      source: 'qddr_reports',
      action: 'qddr_create',
      userAuthId: reportedByAuthId,
      details: { id: data?.id ?? null, reference_no: data?.reference_no }
    })
    await safeCreateNotificationsForRoles({
      roleNames: ['admin', 'qa officer'],
      title: `New QDDR Submitted: ${data?.reference_no || 'Unknown'}`,
      message: `A new Quality Defect & Deviation Report (QDDR) ${data?.reference_no || ''} has been generated. Please review it.`,
      type: 'warning',
      reportId: data?.id ?? null,
      siteId: data?.site_id ?? null
    })
    return res.status(201).json(data)
  } catch (err) {
    next(err)
  }
}

export async function updateQddr(req, res, next) {
  const actorAuthId = getRequestActor(req)
  const { id } = req.params

  try {
    const { data } = await updateQddrReport({ id, body: req.body, actorAuthId })
    const sanitizedUpdates = Object.fromEntries(
      Object.entries(req.body || {}).map(([key, value]) => [
        key,
        QDDR_ENCRYPTED_FIELDS.includes(key) ? '[REDACTED]' : value
      ])
    )
    await writeAudit({
      level: 'audit',
      source: 'qddr_reports',
      action: 'qddr_update',
      userAuthId: actorAuthId,
      details: { id, reference_no: data?.reference_no ?? null, updates: sanitizedUpdates }
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function deleteQddr(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params

  try {
    const { softDeleteQddrReport } = await import('../../services/reports/qddrService.js')
    const { data } = await softDeleteQddrReport({
      id: parseInt(id, 10),
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function editQddr(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params

  try {
    const { editQddrReport } = await import('../../services/reports/qddrService.js')
    const { data } = await editQddrReport({
      id: parseInt(id, 10),
      body: req.body,
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function getQddrRecurringTrends(req, res, next) {
  try {
    const { days = 14 } = req.query
    const actorAuthId = getRequestActor(req)
    let siteId = null
    if (actorAuthId) {
      const { profile, roleName } = await fetchUserRoleAndPermissions(actorAuthId)
      if (profile && !isAdminRole(roleName) && profile.site_id) {
        siteId = profile.site_id
      }
    }
    const { fetchRecurringTrends } = await import('../../services/ai/trendClusteringService.js')
    const clusters = await fetchRecurringTrends({ type: 'QDDR', days: Number(days), siteId })
    return res.json(clusters.map(c => c.reports))
  } catch (err) {
    next(err)
  }
}

export async function rateQddr(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params
  const { rating } = req.body

  try {
    const { data } = await rateQddrReport({
      qddrId: parseInt(id, 10),
      rating,
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function restoreQddr(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params

  try {
    const { restoreQddrReport } = await import('../../services/reports/qddrService.js')
    const { data } = await restoreQddrReport({
      id: parseInt(id, 10),
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function permanentDeleteQddr(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params

  try {
    const { permanentDeleteQddrReport } = await import('../../services/reports/qddrService.js')
    const { data } = await permanentDeleteQddrReport({
      id: parseInt(id, 10),
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}
