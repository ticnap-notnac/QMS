import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockSupabaseFrom, mockDeleteUser, mockCreateUser } = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockDeleteUser: vi.fn(),
  mockCreateUser: vi.fn()
}))

vi.mock('../lib/supabase.js', () => ({
  hasServiceRole: true,
  supabase: {
    from: mockSupabaseFrom,
    auth: {
      admin: {
        createUser: mockCreateUser,
        deleteUser: mockDeleteUser
      }
    }
  }
}))

import { getPrimaryFrontendUrl } from '../services/system/emailService.js'
import { getUsersByRoleNames } from '../lib/notificationHelper.js'
import { createUserWithAuth } from '../services/admin/userService.js'
import { updateUserSchema } from '../validations/userValidation.js'

describe('Step 2.3 — Notifications, Email URLs, Auth Rollback & Validation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getPrimaryFrontendUrl extracts the first trimmed origin from comma-separated FRONTEND_URL', () => {
    expect(getPrimaryFrontendUrl('https://app.example.com/, https://staging.example.com')).toBe('https://app.example.com')
    expect(getPrimaryFrontendUrl('  https://only.example.com/// ')).toBe('https://only.example.com')
  })

  it('getUsersByRoleNames excludes DEACTIVATED/INACTIVE users and enforces siteId scoping', async () => {
    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'roles') {
        return { select: vi.fn().mockResolvedValue({ data: [{ id: 1, role_name: 'QA Officer' }], error: null }) }
      }
      if (table === 'positions') {
        return { select: vi.fn().mockResolvedValue({ data: [], error: null }) }
      }
      if (table === 'users') {
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockResolvedValue({
            data: [
              { id: 1, status: 'ACTIVE', site_id: 10 },
              { id: 2, status: 'DEACTIVATED', site_id: 10 },
              { id: 3, status: 'INACTIVE', site_id: 10 },
              { id: 4, status: 'ACTIVE', site_id: 20 },
              { id: 5, status: 'ACTIVE', site_id: null }
            ],
            error: null
          })
        }
      }
      return { select: vi.fn().mockResolvedValue({ data: [], error: null }) }
    })

    const recipients = await getUsersByRoleNames(['qa officer'], { siteId: 10 })
    expect(recipients.map((u) => u.id)).toEqual([1, 5])
  })

  it('createUserWithAuth rolls back Supabase Auth account when public.users insert fails', async () => {
    mockCreateUser.mockResolvedValueOnce({ data: { user: { id: 'orphan-auth-id' } }, error: null })
    mockDeleteUser.mockResolvedValueOnce({ data: {}, error: null })

    mockSupabaseFrom.mockImplementation(() => ({
      update: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({ data: null, error: null }) // select after update
        .mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } }) // insert fails
    }))

    const result = await createUserWithAuth({
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@gmail.com',
      password: 'Password123!',
      userName: 'jdoe',
      departmentId: 1
    })

    expect(result.error).toBeTruthy()
    expect(result.authUser).toBeNull()
    expect(mockDeleteUser).toHaveBeenCalledWith('orphan-auth-id')
  })

  it('updateUserSchema enforces Gmail-only emails consistently with createUserSchema', () => {
    const bad = updateUserSchema.safeParse({
      params: { id: '1' },
      body: { email: 'user@yahoo.com' }
    })
    expect(bad.success).toBe(false)

    const good = updateUserSchema.safeParse({
      params: { id: '1' },
      body: { email: 'user@gmail.com' }
    })
    expect(good.success).toBe(true)
  })
})
