import NodeCache from 'node-cache'
import { supabase } from '../../lib/supabase.js'
import { fetchUserRoleAndPermissions } from '../../middlewares/roleMiddleware.js'

const resolutionCache = new NodeCache({ stdTTL: 30, checkperiod: 60, useClones: false })
const inFlightResolutionTrends = new Map()
const analyticsCache = new NodeCache({ stdTTL: 30, checkperiod: 60, useClones: false })
const inFlightAnalytics = new Map()

const QDDR_DEFECT_FIELDS = [
  { key: 'crushed_dented', label: 'Crushed / Dented' },
  { key: 'holes_punctures', label: 'Holes & Punctures' },
  { key: 'wet_leaked', label: 'Wet / Leaked' },
  { key: 'open_carton', label: 'Open Carton' },
  { key: 'deformed_torn', label: 'Deformed / Torn' },
  { key: 'stain_graffiti', label: 'Stain / Graffiti' },
  { key: 'bulging', label: 'Bulging' },
  { key: 'improper_stretch_wrapping', label: 'Stretch Wrapping' },
  { key: 'wrong_no_batchcode', label: 'Wrong / No Batch' },
  { key: 'opened_seal', label: 'Opened Seal' },
  { key: 'no_label_broken_label', label: 'Label Issue' },
  { key: 'short_pack', label: 'Short Pack' },
  { key: 'excess_shipment', label: 'Excess Shipment' },
  { key: 'documentation_error', label: 'Doc Error' },
  { key: 'picking_discrepancy', label: 'Picking Discrepancy' }
]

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

const parseResolutionTimeToHours = (resTime, start, end) => {
  if (resTime) {
    const match = String(resTime).match(/(\d+)\s*(day|hour)/i)
    if (match) {
      const value = parseInt(match[1], 10)
      const unit = match[2].toLowerCase()
      if (unit.startsWith('day')) {
        return value * 24
      }
      return value
    }
  }
  if (start && end) {
    const diff = new Date(end) - new Date(start)
    if (diff > 0) {
      return Number((diff / (1000 * 60 * 60)).toFixed(1))
    }
  }
  return null
}

export async function fetchResolutionTrends(userAuthId = null) {
  let callerSiteId = null
  if (userAuthId) {
    const { profile, roleName } = await fetchUserRoleAndPermissions(userAuthId)
    if (profile && !isAdminRole(roleName) && profile.site_id) {
      callerSiteId = profile.site_id
    }
  }

  const cacheKey = `resolution_trends:${callerSiteId ?? 'all'}`
  const cached = resolutionCache.get(cacheKey)
  if (cached) return cached

  if (inFlightResolutionTrends.has(cacheKey)) {
    return inFlightResolutionTrends.get(cacheKey)
  }

  const promise = (async () => {
    try {
      // Only fetch data from the last 12 months to prevent DB slowdowns with large datasets
      const dateOneYearAgo = new Date()
      dateOneYearAgo.setFullYear(dateOneYearAgo.getFullYear() - 1)
      const oneYearAgoStr = dateOneYearAgo.toISOString()

      let carQuery = supabase
        .from('car_reports')
        .select('created_at, request_date, resolution_time, verification_date, updated_at, site_id')
        .eq('status', 'closed')
        .gte('created_at', oneYearAgoStr)

      let qddrQuery = supabase
        .from('qddr_reports')
        .select('created_at, updated_at, site_id')
        .eq('status', 'closed')
        .gte('created_at', oneYearAgoStr)

      if (callerSiteId) {
        const siteFilter = `site_id.is.null,site_id.eq.${callerSiteId}`
        carQuery = carQuery.or(siteFilter)
        qddrQuery = qddrQuery.or(siteFilter)
      }

      const [carsRes, qddrsRes] = await Promise.all([
        carQuery,
        qddrQuery
      ])

      const cars = carsRes.data || []
      const qddrs = qddrsRes.data || []

      const months = {}

      const addValue = (dateStr, val, type) => {
        if (val === null || isNaN(val)) return
        const d = new Date(dateStr)
        if (isNaN(d.getTime())) return
        const monthKey = d.toLocaleString('default', { month: 'short' }) + ' ' + d.getFullYear()
        if (!months[monthKey]) {
          months[monthKey] = {
            carSum: 0, carCount: 0,
            qddrSum: 0, qddrCount: 0,
            rawDate: d
          }
        }
        months[monthKey][`${type}Sum`] += val
        months[monthKey][`${type}Count`] += 1
      }

      cars.forEach(item => {
        const val = parseResolutionTimeToHours(item.resolution_time, item.created_at || item.request_date, item.verification_date || item.updated_at)
        addValue(item.created_at || item.request_date, val, 'car')
      })

      qddrs.forEach(item => {
        const val = parseResolutionTimeToHours(null, item.created_at, item.updated_at)
        addValue(item.created_at, val, 'qddr')
      })

      const result = Object.entries(months)
        .map(([month, data]) => {
          const carAvg = data.carCount > 0 ? Number((data.carSum / data.carCount).toFixed(1)) : null
          const qddrAvg = data.qddrCount > 0 ? Number((data.qddrSum / data.qddrCount).toFixed(1)) : null
          return {
            month,
            CAR: carAvg,
            QDDR: qddrAvg,
            rawDate: data.rawDate.toISOString()
          }
        })
        .sort((a, b) => new Date(a.rawDate) - new Date(b.rawDate))

      resolutionCache.set(cacheKey, result)
      return result
    } finally {
      inFlightResolutionTrends.delete(cacheKey)
    }
  })()

  inFlightResolutionTrends.set(cacheKey, promise)
  return promise
}

export async function fetchPendingRatings(_userAuthId) {
  // NCR ratings are deprecated; return empty array cleanly
  return []
}

function formatMonthKey(date) {
  return date.toLocaleString('en-US', { month: 'short' }) + ' ' + date.getFullYear()
}

export async function fetchDashboardAnalytics(userAuthId = null) {
  let callerSiteId = null
  if (userAuthId) {
    const { profile, roleName } = await fetchUserRoleAndPermissions(userAuthId)
    if (profile && !isAdminRole(roleName) && profile.site_id) {
      callerSiteId = profile.site_id
    }
  }

  const cacheKey = `dashboard_analytics:${callerSiteId ?? 'all'}`
  const cached = analyticsCache.get(cacheKey)
  if (cached) return cached

  if (inFlightAnalytics.has(cacheKey)) {
    return inFlightAnalytics.get(cacheKey)
  }

  const promise = (async () => {
    try {
      const qddrSelectCols = [
        'created_at',
        'status',
        'site_id',
        ...QDDR_DEFECT_FIELDS.map(f => f.key)
      ].join(', ')

      let carQuery = supabase
        .from('car_reports')
        .select('status, responsible_department, created_at, site_id')
        .neq('status', 'deleted')

      let qddrQuery = supabase
        .from('qddr_reports')
        .select(qddrSelectCols)
        .neq('status', 'deleted')

      let schedQuery = supabase
        .from('audit_schedules')
        .select('id, site_id')

      if (callerSiteId) {
        const siteFilter = `site_id.is.null,site_id.eq.${callerSiteId}`
        carQuery = carQuery.or(siteFilter)
        qddrQuery = qddrQuery.or(siteFilter)
        schedQuery = schedQuery.or(siteFilter)
      }

      const [carsRes, qddrsRes, schedRes, runsRes] = await Promise.all([
        carQuery,
        qddrQuery,
        schedQuery,
        supabase
          .from('audit_runs')
          .select('id, schedule_id, completed_at')
          .not('completed_at', 'is', null)
      ])

      const cars = carsRes.data || []
      const qddrs = qddrsRes.data || []
      const schedules = schedRes.data || []
      const completedRuns = runsRes.data || []

      // 1. CAR Lifecycle Status Distribution
      const statusBuckets = { open: 0, under_verification: 0, closed: 0 }
      const deptMap = new Map()

      cars.forEach((c) => {
        const normStatus = String(c.status || 'open').trim().toLowerCase()
        let bucket = 'open'
        if (normStatus === 'closed') bucket = 'closed'
        else if (normStatus === 'under_verification') bucket = 'under_verification'

        statusBuckets[bucket] += 1

        // 4. CARs by Responsible Department
        const deptName = String(c.responsible_department || '').trim() || 'Unassigned'
        if (!deptMap.has(deptName)) {
          deptMap.set(deptName, { department: deptName, open: 0, underVerification: 0, closed: 0, total: 0 })
        }
        const deptEntry = deptMap.get(deptName)
        if (bucket === 'closed') deptEntry.closed += 1
        else if (bucket === 'under_verification') deptEntry.underVerification += 1
        else deptEntry.open += 1
        deptEntry.total += 1
      })

      const carStatusDistribution = [
        { key: 'open', name: 'Open', value: statusBuckets.open },
        { key: 'under_verification', name: 'Under Verification', value: statusBuckets.under_verification },
        { key: 'closed', name: 'Closed', value: statusBuckets.closed }
      ].filter(item => item.value > 0)

      const carsByDepartment = Array.from(deptMap.values())
        .sort((a, b) => b.total - a.total)
        .slice(0, 8)

      // 2. QDDR Defect Pareto Chart
      const defectCounts = QDDR_DEFECT_FIELDS.map((field) => {
        let count = 0
        qddrs.forEach((q) => {
          if (q[field.key]) count += 1
        })
        return { name: field.label, count }
      })
        .filter(item => item.count > 0)
        .sort((a, b) => b.count - a.count)

      let paretoSource = defectCounts
      if (defectCounts.length > 8) {
        const topSeven = defectCounts.slice(0, 7)
        const otherSum = defectCounts.slice(7).reduce((sum, item) => sum + item.count, 0)
        paretoSource = [...topSeven, { name: 'Other Defects', count: otherSum }]
      }

      const totalDefectCount = paretoSource.reduce((sum, item) => sum + item.count, 0)
      let cumulativeSum = 0
      const qddrDefectPareto = paretoSource.map((item) => {
        cumulativeSum += item.count
        return {
          name: item.name,
          count: item.count,
          cumulativePercent: totalDefectCount > 0 ? Math.round((cumulativeSum / totalDefectCount) * 100) : 0
        }
      })

      // 3. Audit Findings Severity Breakdown
      const visibleScheduleIds = new Set(schedules.map(s => s.id))
      const visibleRunIds = completedRuns
        .filter(r => visibleScheduleIds.has(r.schedule_id))
        .map(r => r.id)

      const findingsCounts = { compliant: 0, ofi: 0, minor_nc: 0, major_nc: 0, na: 0 }
      if (visibleRunIds.length > 0) {
        const { data: resultsData } = await supabase
          .from('audit_results')
          .select('status')
          .in('run_id', visibleRunIds)

        ;(resultsData || []).forEach((r) => {
          const st = String(r.status || '').trim().toLowerCase()
          if (st in findingsCounts) {
            findingsCounts[st] += 1
          }
        })
      }

      const auditFindingsBreakdown = [
        { key: 'compliant', name: 'Compliant', value: findingsCounts.compliant },
        { key: 'ofi', name: 'OFI', value: findingsCounts.ofi },
        { key: 'minor_nc', name: 'Minor NC', value: findingsCounts.minor_nc },
        { key: 'major_nc', name: 'Major NC', value: findingsCounts.major_nc },
        { key: 'na', name: 'N/A', value: findingsCounts.na }
      ].filter(item => item.value > 0)

      // 5. Monthly Issue Volume Trend (CAR vs. QDDR over the last 12 months)
      const now = new Date()
      const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
      const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1)
      const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1)

      const monthlyMap = new Map()
      let earliestActiveMonth = null

      const recordMonthlyItem = (dateStr, type) => {
        if (!dateStr) return
        const d = new Date(dateStr)
        if (isNaN(d.getTime()) || d < twelveMonthsAgo) return
        const monthStart = new Date(d.getFullYear(), d.getMonth(), 1)
        if (!earliestActiveMonth || monthStart < earliestActiveMonth) {
          earliestActiveMonth = monthStart
        }
        const key = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, '0')}`
        if (!monthlyMap.has(key)) {
          monthlyMap.set(key, { CAR: 0, QDDR: 0 })
        }
        monthlyMap.get(key)[type] += 1
      }

      cars.forEach(c => recordMonthlyItem(c.created_at, 'CAR'))
      qddrs.forEach(q => recordMonthlyItem(q.created_at, 'QDDR'))

      const monthlyIssueVolume = []
      if (earliestActiveMonth) {
        const windowStart = earliestActiveMonth < sixMonthsAgo ? earliestActiveMonth : sixMonthsAgo
        const cursor = new Date(windowStart.getFullYear(), windowStart.getMonth(), 1)
        while (cursor <= currentMonthStart) {
          const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`
          const counts = monthlyMap.get(key) || { CAR: 0, QDDR: 0 }
          monthlyIssueVolume.push({
            month: formatMonthKey(cursor),
            CAR: counts.CAR,
            QDDR: counts.QDDR,
            Total: counts.CAR + counts.QDDR
          })
          cursor.setMonth(cursor.getMonth() + 1)
        }
      }

      const result = {
        carStatusDistribution,
        qddrDefectPareto,
        auditFindingsBreakdown,
        carsByDepartment,
        monthlyIssueVolume
      }

      analyticsCache.set(cacheKey, result)
      return result
    } finally {
      inFlightAnalytics.delete(cacheKey)
    }
  })()

  inFlightAnalytics.set(cacheKey, promise)
  return promise
}
