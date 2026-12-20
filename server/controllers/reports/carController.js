import { getRequestActor } from '../../lib/requestUtils.js'
import { fetchUserRoleAndPermissions } from '../../middlewares/roleMiddleware.js'
import { isAdminRole } from '../../utils/roleUtils.js'
import { writeAudit } from '../../lib/audit.js'
import { createCarReport, submitCapaReport, verifyCarEffectiveness, fetchCarsForClause, fetchCarReportById, listCarReports } from '../../services/reports/carService.js'
import { safeCreateNotificationsForRoles } from '../../lib/notificationHelper.js'

export async function listCars(req, res, next) {
  const actorAuthId = getRequestActor(req)
  const { status, limit, summary } = req.query || {}
  const isSummary = summary === 'true' || summary === '1'
  try {
    const data = await listCarReports({ status, limit, summary: isSummary, actorAuthId })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function createCar(req, res, next) {
  const reportedByAuthId = getRequestActor(req)
  if (!reportedByAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })

  try {
    const { data } = await createCarReport({ body: req.body, reportedByAuthId })
    await writeAudit({
      level: 'audit',
      source: 'car_reports',
      action: 'car_create',
      userAuthId: reportedByAuthId,
      details: { id: data?.id ?? null, reference_no: data?.reference_no }
    })
    await safeCreateNotificationsForRoles({
      roleNames: ['admin', 'qa officer'],
      title: `New CAR Submitted: ${data?.reference_no || 'Unknown'}`,
      message: `A new Corrective Action Report (CAR) ${data?.reference_no || ''} has been generated. Please review it.`,
      type: 'warning',
      reportId: data?.id ?? null,
      siteId: data?.site_id ?? null
    })
    return res.status(201).json(data)
  } catch (err) {
    next(err)
  }
}

export async function submitCapa(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params
  const { rootCauseAnalysis, correctiveAction, preventiveAction, targetVerificationDate } = req.body

  try {
    const { data } = await submitCapaReport({
      carId: parseInt(id, 10),
      rootCauseAnalysis,
      correctiveAction,
      preventiveAction,
      targetVerificationDate,
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function verifyCar(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params
  const { outcome, notes, verificationRating } = req.body

  try {
    const { data } = await verifyCarEffectiveness({
      carId: parseInt(id, 10),
      outcome,
      notes,
      verificationRating,
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function getCarById(req, res, next) {
  try {
    const carId = Number.parseInt(req.params.id, 10)
    if (!Number.isFinite(carId)) {
      return res.status(400).json({ error: 'Invalid CAR ID.' })
    }

    const actorAuthId = getRequestActor(req)
    const car = await fetchCarReportById(carId, actorAuthId)
    if (!car) {
      return res.status(404).json({ error: 'CAR report not found.' })
    }

    return res.json(car)
  } catch (err) {
    next(err)
  }
}

export async function getCarsForClause(req, res, next) {
  try {
    const clauseId = req.params.clauseId
    if (!clauseId || typeof clauseId !== 'string' || clauseId.trim().length === 0) {
      return res.status(400).json({ error: 'Invalid clause ID.' })
    }

    const actorAuthId = getRequestActor(req)
    const cars = await fetchCarsForClause(clauseId.trim(), actorAuthId)
    return res.json(cars)
  } catch (err) {
    next(err)
  }
}

export async function editCar(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params

  try {
    const { updateCarReport } = await import('../../services/reports/carService.js')
    const { data } = await updateCarReport({
      carId: parseInt(id, 10),
      body: req.body,
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function deleteCar(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params

  try {
    const { softDeleteCarReport } = await import('../../services/reports/carService.js')
    const { data } = await softDeleteCarReport({
      carId: parseInt(id, 10),
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}


export async function getCarRecurringTrends(req, res, next) {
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
    const clusters = await fetchRecurringTrends({ type: 'CAR', days: Number(days), siteId })
    return res.json(clusters.map(c => c.reports))
  } catch (err) {
    next(err)
  }
}

export async function rateCar(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params
  const { rating } = req.body

  try {
    const { rateCarReport } = await import('../../services/reports/carService.js')
    const { data } = await rateCarReport({
      carId: parseInt(id, 10),
      rating,
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function restoreCar(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params

  try {
    const { restoreCarReport } = await import('../../services/reports/carService.js')
    const { data } = await restoreCarReport({
      carId: parseInt(id, 10),
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}

export async function permanentDeleteCar(req, res, next) {
  const actorAuthId = getRequestActor(req)
  if (!actorAuthId) return res.status(400).json({ error: 'Missing x-user-auth-id header.' })
  const { id } = req.params

  try {
    const { permanentDeleteCarReport } = await import('../../services/reports/carService.js')
    const { data } = await permanentDeleteCarReport({
      carId: parseInt(id, 10),
      actorAuthId
    })
    return res.json(data)
  } catch (err) {
    next(err)
  }
}
