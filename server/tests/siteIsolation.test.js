import { describe, it, expect, vi, beforeEach } from 'vitest'

const {
  mockFetchUserRoleAndPermissions,
  mockSupabaseFrom,
  mockFetchRecurringTrends
} = vi.hoisted(() => ({
  mockFetchUserRoleAndPermissions: vi.fn(),
  mockSupabaseFrom: vi.fn(),
  mockFetchRecurringTrends: vi.fn()
}))

vi.mock('../middlewares/roleMiddleware.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchUserRoleAndPermissions: mockFetchUserRoleAndPermissions
  }
})

vi.mock('../lib/supabase.js', () => ({
  supabase: {
    from: mockSupabaseFrom
  }
}))

vi.mock('../services/ai/trendClusteringService.js', () => ({
  fetchRecurringTrends: mockFetchRecurringTrends
}))

import {
  assertSameSiteOrAdmin,
  submitCapaReport,
  softDeleteCarReport,
  restoreCarReport,
  permanentDeleteCarReport,
  updateCarReport,
  rateCarReport
} from '../services/reports/carService.js'
import { rateQddrReport } from '../services/reports/qddrService.js'
import { getCarRecurringTrends } from '../controllers/reports/carController.js'
import { getQddrRecurringTrends } from '../controllers/reports/qddrController.js'

function mockSingleRowQuery(row) {
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null })
  }
  return chain
}

describe('Step 1.2 — Site Isolation Enforcement', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('assertSameSiteOrAdmin blocks cross-site non-admin with 403, allows same-site & admin', async () => {
    mockFetchUserRoleAndPermissions.mockResolvedValueOnce({
      profile: { id: 1, auth_id: 'u1', site_id: 'site-A' },
      roleName: 'qa officer',
      permissions: null
    })
    await expect(assertSameSiteOrAdmin('u1', 'site-B', 'edit CARs')).rejects.toMatchObject({
      status: 403
    })

    mockFetchUserRoleAndPermissions.mockResolvedValueOnce({
      profile: { id: 1, auth_id: 'u1', site_id: 'site-A' },
      roleName: 'qa officer',
      permissions: null
    })
    await expect(assertSameSiteOrAdmin('u1', 'site-A', 'edit CARs')).resolves.toBeUndefined()

    mockFetchUserRoleAndPermissions.mockResolvedValueOnce({
      profile: { id: 2, auth_id: 'admin1', site_id: 'site-A' },
      roleName: 'Admin',
      permissions: null
    })
    await expect(assertSameSiteOrAdmin('admin1', 'site-B', 'edit CARs')).resolves.toBeUndefined()
  })

  it('rejects cross-site non-admin on all 6 CAR mutation service functions', async () => {
    mockFetchUserRoleAndPermissions.mockResolvedValue({
      profile: { id: 1, auth_id: 'u1', site_id: 'site-A' },
      roleName: 'qa officer',
      permissions: null
    })
    mockSupabaseFrom.mockImplementation(() =>
      mockSingleRowQuery({ id: 99, reference_no: 'CAR-0099', status: 'closed', site_id: 'site-B' })
    )

    await expect(submitCapaReport({
      carId: 99,
      rootCauseAnalysis: 'rca',
      correctiveAction: 'ca',
      preventiveAction: 'pa',
      actorAuthId: 'u1'
    })).rejects.toMatchObject({ status: 403 })

    await expect(softDeleteCarReport({ carId: 99, actorAuthId: 'u1' })).rejects.toMatchObject({ status: 403 })
    await expect(restoreCarReport({ carId: 99, actorAuthId: 'u1' })).rejects.toMatchObject({ status: 403 })
    await expect(permanentDeleteCarReport({ carId: 99, actorAuthId: 'u1' })).rejects.toMatchObject({ status: 403 })
    await expect(updateCarReport({ carId: 99, body: { others: 'x' }, actorAuthId: 'u1' })).rejects.toMatchObject({ status: 403 })
    await expect(rateCarReport({ carId: 99, rating: 5, actorAuthId: 'u1' })).rejects.toMatchObject({ status: 403 })
  })

  it('rejects cross-site non-admin on rateQddrReport', async () => {
    mockFetchUserRoleAndPermissions.mockResolvedValue({
      profile: { id: 1, auth_id: 'u1', site_id: 'site-A' },
      roleName: 'warehouse supervisor',
      permissions: null
    })
    mockSupabaseFrom.mockImplementation(() =>
      mockSingleRowQuery({ id: 55, reference_no: 'QDDR-0055', status: 'closed', site_id: 'site-B' })
    )

    await expect(rateQddrReport({ qddrId: 55, rating: 4, actorAuthId: 'u1' })).rejects.toMatchObject({
      status: 403
    })
  })

  it('passes non-admin siteId to fetchRecurringTrends for CAR and QDDR, and null for Admin', async () => {
    mockFetchRecurringTrends.mockResolvedValue([])
    const res = { json: vi.fn() }
    const next = vi.fn()

    // Non-admin CAR trends
    mockFetchUserRoleAndPermissions.mockResolvedValueOnce({
      profile: { id: 1, auth_id: 'u1', site_id: 'site-A' },
      roleName: 'qa officer'
    })
    await getCarRecurringTrends({ query: { days: '14' }, user: { id: 'u1' }, headers: {} }, res, next)
    expect(mockFetchRecurringTrends).toHaveBeenLastCalledWith({ type: 'CAR', days: 14, siteId: 'site-A' })

    // Non-admin QDDR trends
    mockFetchUserRoleAndPermissions.mockResolvedValueOnce({
      profile: { id: 1, auth_id: 'u1', site_id: 'site-A' },
      roleName: 'qa officer'
    })
    await getQddrRecurringTrends({ query: { days: '30' }, user: { id: 'u1' }, headers: {} }, res, next)
    expect(mockFetchRecurringTrends).toHaveBeenLastCalledWith({ type: 'QDDR', days: 30, siteId: 'site-A' })

    // Admin CAR trends -> siteId: null
    mockFetchUserRoleAndPermissions.mockResolvedValueOnce({
      profile: { id: 2, auth_id: 'admin1', site_id: 'site-A' },
      roleName: 'Admin'
    })
    await getCarRecurringTrends({ query: { days: '14' }, user: { id: 'admin1' }, headers: {} }, res, next)
    expect(mockFetchRecurringTrends).toHaveBeenLastCalledWith({ type: 'CAR', days: 14, siteId: null })
  })
})
