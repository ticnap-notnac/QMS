import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockGetUser = vi.fn()
const mockFrom = vi.fn()

vi.mock('../lib/supabase.js', () => ({
  supabase: {
    auth: {
      getUser: (...args) => mockGetUser(...args),
    },
    from: (...args) => mockFrom(...args),
    rpc: vi.fn(),
  },
  hasServiceRole: true,
}))

vi.mock('../lib/ensureIntegrationSchema.js', () => ({
  ensureIntegrationSchema: vi.fn().mockResolvedValue(undefined),
}))

import { updateQddrSchema } from '../validations/qddrValidation.js'
import { authMiddleware } from '../middlewares/authMiddleware.js'
import { extractKeywords, extractKeywordsWithLLM, jaccardSimilarity } from '../utils/cbr.js'
import { dispatchClosedQddrToInventoryIntegration } from '../services/integrations/integrationService.js'
import { updateTemplate } from '../services/audit/auditChecklistService.js'

function mockRes() {
  const res = {}
  res.status = vi.fn().mockReturnValue(res)
  res.json = vi.fn().mockReturnValue(res)
  return res
}

describe('Batch 2 Backend Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('updateQddrSchema normalizes open/closed and rejects deleted or arbitrary statuses', () => {
    const valid = updateQddrSchema.safeParse({ body: { status: 'CLOSED' } })
    expect(valid.success).toBe(true)
    expect(valid.data.body.status).toBe('closed')

    const deletedAttempt = updateQddrSchema.safeParse({ body: { status: 'deleted' } })
    expect(deletedAttempt.success).toBe(false)

    const bogusAttempt = updateQddrSchema.safeParse({ body: { status: 'archived' } })
    expect(bogusAttempt.success).toBe(false)
  })

  it('authMiddleware fails closed with 403 when user profile row is missing', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: 'orphan-auth-id-1' } }, error: null })
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValueOnce({ data: null, error: null }),
    })

    const req = { headers: { authorization: 'Bearer valid-orphan-token-1' } }
    const res = mockRes()
    const next = vi.fn()

    await authMiddleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('authMiddleware fails closed with 503 when profile lookup returns a DB error', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: 'db-err-auth-id-2' } }, error: null })
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValueOnce({ data: null, error: { message: 'connection reset' } }),
    })

    const req = { headers: { authorization: 'Bearer valid-dberr-token-2' } }
    const res = mockRes()
    const next = vi.fn()

    await authMiddleware(req, res, next)
    expect(res.status).toHaveBeenCalledWith(503)
    expect(next).not.toHaveBeenCalled()
  })

  it('extractKeywordsWithLLM produces single-word tokens compatible with local extractKeywords', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'forklift damage, crushed carton, wet pallet' }] } }]
      })
    })

    const llmSet = await extractKeywordsWithLLM('Forklift damaged a crushed carton on pallet', 'fake-key')
    const localSet = extractKeywords('Forklift impact caused crushed carton near dock')
    fetchSpy.mockRestore()

    expect(llmSet.has('forklift')).toBe(true)
    expect(llmSet.has('carton')).toBe(true)
    expect(jaccardSimilarity(llmSet, localSet)).toBeGreaterThan(0.2)
  })

  it('dispatchClosedQddrToInventoryIntegration skips duplicate stock deduction when already pushed', async () => {
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValueOnce({ data: { inventory_sync_status: 'pushed' }, error: null }),
    })

    const result = await dispatchClosedQddrToInventoryIntegration({ id: 99, reference_no: 'QDDR-099', qty: 10 })
    expect(result).toEqual({ skipped: true, reason: 'already_pushed' })
    expect(mockFrom).toHaveBeenCalledTimes(1)
  })

  it('updateTemplate preserves existing checklist items when items array is omitted', async () => {
    // 1. Fetch existing template
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValueOnce({ data: { id: 5, site_id: 1 }, error: null }),
    })
    // 2. Update template metadata
    mockFrom.mockReturnValueOnce({
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValueOnce({ data: { id: 5, title: 'Renamed' }, error: null }),
    })

    const updated = await updateTemplate(5, { title: 'Renamed', description: 'Desc', standardId: null }, null)
    expect(updated.title).toBe('Renamed')
    // Must NOT call from('audit_checklist_items') when items is undefined
    expect(mockFrom).toHaveBeenCalledTimes(2)
  })
})
