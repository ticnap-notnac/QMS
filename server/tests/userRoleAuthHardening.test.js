import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockSupabaseFrom, mockInsertSystemLog } = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockInsertSystemLog: vi.fn()
}))

vi.mock('../lib/supabase.js', () => ({
  hasServiceRole: true,
  supabase: {
    from: mockSupabaseFrom
  }
}))

vi.mock('../services/system/logService.js', () => ({
  getSystemLogs: vi.fn(),
  insertSystemLog: mockInsertSystemLog,
  recordSystemLogRead: vi.fn()
}))

import { validateAssignablePermissions } from '../controllers/admin/roleController.js'
import { deleteUser, updateUser, updateUserStatus } from '../controllers/admin/userController.js'
import { fetchAllUsers } from '../services/admin/userService.js'
import { getOrFetchAuthUser, invalidateRbacCache, clearAllAuthCaches } from '../lib/authCache.js'
import { insertLog } from '../controllers/system/logController.js'

function mockRes() {
  const res = {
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
  return res
}

describe('Step 1.3 — User Site-Scoping, PII Redaction, Role Escalation, Auth Cache & Log Hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearAllAuthCaches()
  })

  it('validateAssignablePermissions blocks non-admin privilege escalation and allows Admins', () => {
    const actorPerms = { pages: ['dashboard', 'reports'], rights: ['view_car_reports', 'create_car_report'] }

    // Non-admin trying to grant admin_panel -> blocked
    expect(validateAssignablePermissions({ pages: ['admin_panel'], rights: [] }, 'QA Officer', actorPerms)).toBeTruthy()
    // Non-admin trying to grant manage_users -> blocked
    expect(validateAssignablePermissions({ pages: ['dashboard'], rights: ['manage_users'] }, 'QA Officer', actorPerms)).toBeTruthy()
    // Non-admin trying to grant a right they don't hold -> blocked
    expect(validateAssignablePermissions({ pages: ['dashboard'], rights: ['edit_delete_report'] }, 'QA Officer', actorPerms)).toBeTruthy()
    // Non-admin granting subset of own non-restricted perms -> allowed
    expect(validateAssignablePermissions({ pages: ['dashboard'], rights: ['view_car_reports'] }, 'QA Officer', actorPerms)).toBeNull()
    // Admin granting anything -> allowed
    expect(validateAssignablePermissions({ pages: ['admin_panel'], rights: ['manage_users', 'manage_roles'] }, 'Admin', actorPerms)).toBeNull()
  })

  it('blocks non-admin cross-site deleteUser, updateUser, and updateUserStatus with 403', async () => {
    mockSupabaseFrom.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: 50, role_id: 3, position_id: 2, site_id: 2 },
        error: null
      })
    }))

    const baseReq = {
      params: { id: '50' },
      headers: {},
      user: { id: 'actor-auth' },
      dbUser: { id: 10, role_name: 'QA Officer', site_id: 1 }
    }

    const resDel = mockRes()
    await deleteUser({ ...baseReq }, resDel)
    expect(resDel.statusCode).toBe(403)

    const resUpd = mockRes()
    await updateUser({ ...baseReq, body: { firstName: 'Jane' } }, resUpd)
    expect(resUpd.statusCode).toBe(403)

    const resStatus = mockRes()
    await updateUserStatus({ ...baseReq, body: { status: 'DEACTIVATED' } }, resStatus)
    expect(resStatus.statusCode).toBe(403)
  })

  it('fetchAllUsers redacts email and contact_number when includePii is false', async () => {
    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'users') {
        const rows = [{
          id: 1,
          first_name: 'Alice',
          last_name: 'Smith',
          user_name: 'asmith',
          email: 'alice@gmail.com',
          contact_number: '09171234567',
          role_id: 2,
          department_id: 1,
          auth_id: 'secret-auth-id',
          status: 'ACTIVE',
          site_id: 1,
          position_id: 1
        }]
        return {
          select: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockReturnThis(),
          or: vi.fn().mockResolvedValue({ data: rows, error: null }),
          then: (resolve) => resolve({ data: rows, error: null })
        }
      }
      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null })
      }
    })

    const basicRes = await fetchAllUsers({ actorRoleName: 'user', actorSiteId: 1, includePii: false })
    expect(basicRes.error).toBeNull()
    expect(basicRes.data[0].email).toBeUndefined()
    expect(basicRes.data[0].contact_number).toBeUndefined()
    expect(basicRes.data[0].auth_id).toBeUndefined()
    expect(basicRes.data[0].first_name).toBe('Alice')

    const mgrRes = await fetchAllUsers({ actorRoleName: 'QA Officer', actorSiteId: 1, includePii: true })
    expect(mgrRes.data[0].email).toBe('alice@gmail.com')
    expect(mgrRes.data[0].contact_number).toBe('09171234567')
  })

  it('invalidateRbacCache immediately evicts cached JWT tokens for that authId', async () => {
    const fetcher = vi.fn().mockResolvedValue({ data: { user: { id: 'auth-99' } }, error: null })

    await getOrFetchAuthUser('tok-abc', fetcher)
    await getOrFetchAuthUser('tok-abc', fetcher)
    expect(fetcher).toHaveBeenCalledTimes(1)

    invalidateRbacCache('auth-99')

    await getOrFetchAuthUser('tok-abc', fetcher)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('insertLog whitelists fields, rejects missing action, and enforces req.user.id', async () => {
    mockInsertSystemLog.mockResolvedValue([{ id: 1 }])

    const badRes = mockRes()
    await insertLog({ body: { level: 'audit' }, user: { id: 'u1' }, ip: '1.2.3.4' }, badRes, vi.fn())
    expect(badRes.statusCode).toBe(400)

    const okRes = mockRes()
    await insertLog({
      body: {
        level: 'invalid_level',
        source: 'settings',
        action: 'profile_update',
        user_auth_id: 'spoofed-id',
        extra_column: 'drop_me',
        details: { ok: true }
      },
      user: { id: 'real-user-id' },
      ip: '1.2.3.4'
    }, okRes, vi.fn())

    expect(mockInsertSystemLog).toHaveBeenCalledWith({
      level: 'info',
      source: 'settings',
      action: 'profile_update',
      details: { ok: true },
      user_auth_id: 'real-user-id',
      ip: '1.2.3.4'
    })
  })
})
