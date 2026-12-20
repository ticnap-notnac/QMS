import { describe, it, expect, vi, beforeEach } from 'vitest'

const {
  mockGetJobById,
  mockSend,
  mockFetchUserRoleAndPermissions
} = vi.hoisted(() => ({
  mockGetJobById: vi.fn(),
  mockSend: vi.fn(),
  mockFetchUserRoleAndPermissions: vi.fn()
}))

vi.mock('../lib/supabase.js', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn()
  }
}))

vi.mock('../utils/queue.js', () => ({
  default: {
    getJobById: mockGetJobById,
    send: mockSend
  }
}))

vi.mock('../middlewares/roleMiddleware.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchUserRoleAndPermissions: mockFetchUserRoleAndPermissions
  }
})

import {
  resolveIsQddrRequest,
  normalizeCarCategory
} from '../services/ai/suggestionService.js'
import { getJobStatus } from '../controllers/ai/suggestionController.js'

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code
      return this
    },
    json(payload) {
      this.body = payload
      return this
    }
  }
}

describe('Step 2.2 — AI/CBR Routing, Category Normalization & Job Security', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('resolveIsQddrRequest respects explicit CAR reportType even when description mentions warehouse/disposal', () => {
    expect(resolveIsQddrRequest({
      reportType: 'CAR',
      issueType: 'Internal Audit',
      description: 'Improper warehouse pallet disposal procedure in dock 2'
    })).toBe(false)

    expect(resolveIsQddrRequest({
      reportType: 'QDDR',
      issueType: 'General',
      description: 'Damaged carton'
    })).toBe(true)

    expect(resolveIsQddrRequest({
      reportType: '',
      issueType: '',
      description: 'Crushed_dented cartons in warehouse'
    })).toBe(true)
  })

  it('normalizeCarCategory aligns display labels with Migration 030 canonical slugs', () => {
    expect(normalizeCarCategory('Customer Audit Non-Conformance')).toBe('customer_audit')
    expect(normalizeCarCategory('customer_audit')).toBe('customer_audit')
    expect(normalizeCarCategory('Customer Complaint')).toBe('customer_complaint')
    expect(normalizeCarCategory('customer_complaint')).toBe('customer_complaint')
    expect(normalizeCarCategory('Internal Audit')).toBe('internal_audit')
  })

  it('getJobStatus rejects arbitrary queue names with 400 and cross-user lookups with 403', async () => {
    const badQueueRes = mockRes()
    await getJobStatus(
      { params: { jobId: 'job-1' }, query: { queue: 'pgboss-internal-queue' }, user: { id: 'u1' } },
      badQueueRes,
      vi.fn()
    )
    expect(badQueueRes.statusCode).toBe(400)
    expect(mockGetJobById).not.toHaveBeenCalled()

    // Cross-user non-admin -> 403
    mockGetJobById.mockResolvedValueOnce({
      state: 'completed',
      data: { requesterId: 'owner-user' },
      output: { corrective_action: 'secret' }
    })
    mockFetchUserRoleAndPermissions.mockResolvedValueOnce({
      profile: { id: 2, auth_id: 'other-user' },
      roleName: 'QA Officer'
    })
    const forbiddenRes = mockRes()
    await getJobStatus(
      { params: { jobId: 'job-1' }, query: {}, user: { id: 'other-user' } },
      forbiddenRes,
      vi.fn()
    )
    expect(forbiddenRes.statusCode).toBe(403)

    // Owner -> 200
    mockGetJobById.mockResolvedValueOnce({
      state: 'completed',
      data: { requesterId: 'owner-user' },
      output: { corrective_action: 'ok' }
    })
    const okRes = mockRes()
    await getJobStatus(
      { params: { jobId: 'job-1' }, query: {}, user: { id: 'owner-user' } },
      okRes,
      vi.fn()
    )
    expect(okRes.statusCode).toBe(200)
    expect(okRes.body.state).toBe('completed')
  })
})
