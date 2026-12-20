import { describe, it, expect, vi, beforeEach } from 'vitest'

process.env.DB_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

const {
  mockSupabaseFrom,
  mockWriteAudit,
  mockFetchUserRoleAndPermissions
} = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockWriteAudit: vi.fn(),
  mockFetchUserRoleAndPermissions: vi.fn()
}))

vi.mock('../lib/supabase.js', () => ({
  supabase: {
    from: mockSupabaseFrom
  }
}))

vi.mock('../lib/audit.js', () => ({
  writeAudit: mockWriteAudit
}))

vi.mock('../middlewares/roleMiddleware.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    fetchUserRoleAndPermissions: mockFetchUserRoleAndPermissions
  }
})

import { encryptFields, CAR_ENCRYPTED_FIELDS, QDDR_ENCRYPTED_FIELDS } from '../utils/crypto.js'
import {
  softDeleteCarReport,
  restoreCarReport,
  permanentDeleteCarReport
} from '../services/reports/carService.js'
import {
  softDeleteQddrReport,
  restoreQddrReport
} from '../services/reports/qddrService.js'
import { updateQddr } from '../controllers/reports/qddrController.js'

describe('Step 2.1 — Decryption on Delete/Restore & QDDR Audit Log Redaction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFetchUserRoleAndPermissions.mockResolvedValue({
      profile: { id: 1, auth_id: 'admin-1', site_id: 1 },
      roleName: 'Admin',
      permissions: null
    })
  })

  it('decrypts CAR fields returned by softDelete, restore, and permanentDelete', async () => {
    const encryptedRow = encryptFields({
      id: 10,
      reference_no: 'CAR-0010',
      site_id: 1,
      status: 'deleted',
      details_of_nonconformance: 'Sensitive defect detail',
      root_cause_analysis: 'Sensitive RCA',
      corrective_action: 'Sensitive CA',
      preventive_action: 'Sensitive PA',
      verification_notes: 'Sensitive VoE'
    }, CAR_ENCRYPTED_FIELDS)

    mockSupabaseFrom.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: encryptedRow, error: null })
    }))

    for (const fn of [softDeleteCarReport, restoreCarReport, permanentDeleteCarReport]) {
      const { data } = await fn({ carId: 10, actorAuthId: 'admin-1' })
      expect(data.details_of_nonconformance).toBe('Sensitive defect detail')
      expect(data.root_cause_analysis).toBe('Sensitive RCA')
      expect(data.corrective_action).toBe('Sensitive CA')
      expect(data.preventive_action).toBe('Sensitive PA')
      expect(data.verification_notes).toBe('Sensitive VoE')
    }
  })

  it('decrypts QDDR fields returned by softDelete and restore', async () => {
    const encryptedRow = encryptFields({
      id: 20,
      reference_no: 'QDDR-0020',
      site_id: 1,
      status: 'deleted',
      reason_of_discrepancy: 'Crushed pallets in dock 4',
      corrective_action: 'Quarantine affected batch',
      preventive_action: 'Retrain forklift operators'
    }, QDDR_ENCRYPTED_FIELDS)

    mockSupabaseFrom.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: encryptedRow, error: null })
    }))

    for (const fn of [softDeleteQddrReport, restoreQddrReport]) {
      const { data } = await fn({ id: 20, actorAuthId: 'admin-1' })
      expect(data.reason_of_discrepancy).toBe('Crushed pallets in dock 4')
      expect(data.corrective_action).toBe('Quarantine affected batch')
      expect(data.preventive_action).toBe('Retrain forklift operators')
    }
  })

  it('updateQddr redacts sensitive QDDR narrative fields before writing to system_logs', async () => {
    const existingRow = { id: 30, reference_no: 'QDDR-0030', site_id: 1, status: 'open' }
    mockSupabaseFrom.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: existingRow, error: null })
    }))

    const req = {
      params: { id: '30' },
      headers: {},
      user: { id: 'admin-1' },
      body: {
        status: 'open',
        reason_of_discrepancy: 'Confidential supplier issue',
        corrective_action: 'Confidential CA',
        preventive_action: 'Confidential PA'
      }
    }
    const res = { json: vi.fn() }
    const next = vi.fn()

    await updateQddr(req, res, next)

    expect(next).not.toHaveBeenCalled()
    expect(mockWriteAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'qddr_update',
      details: expect.objectContaining({
        id: '30',
        updates: {
          status: 'open',
          reason_of_discrepancy: '[REDACTED]',
          corrective_action: '[REDACTED]',
          preventive_action: '[REDACTED]'
        }
      })
    }))
  })
})
