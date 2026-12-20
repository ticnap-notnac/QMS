import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockSupabaseFrom, mockDeleteAuthUser, mockWriteAudit } = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockDeleteAuthUser: vi.fn(),
  mockWriteAudit: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../lib/supabase.js', () => ({
  hasServiceRole: true,
  supabase: {
    from: mockSupabaseFrom,
    auth: {
      admin: {
        deleteUser: mockDeleteAuthUser,
      },
    },
  },
}))

vi.mock('../lib/audit.js', () => ({
  writeAudit: mockWriteAudit,
}))

import { deleteUserById } from '../services/admin/userService.js'

function createFromMock({
  userRow = {
    id: 145,
    first_name: 'Mix',
    last_name: 'Montoya',
    user_name: 'mmontoya',
    email: 'mix@gmail.com',
    auth_id: 'auth-145',
    position_id: 2,
  },
  dbDeleteError = null,
} = {}) {
  const calls = []

  mockSupabaseFrom.mockImplementation((table) => ({
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: userRow, error: null }),
      }),
    }),
    update: vi.fn((payload) => ({
      eq: vi.fn((col, val) => {
        calls.push({ op: 'update', table, payload, col, val })
        return Promise.resolve({ data: null, error: null })
      }),
    })),
    delete: vi.fn(() => ({
      eq: vi.fn((col, val) => {
        calls.push({ op: 'delete', table, col, val })
        if (table === 'users') {
          return Promise.resolve({ data: null, error: dbDeleteError })
        }
        return Promise.resolve({ data: null, error: null })
      }),
    })),
  }))

  return calls
}

describe('deleteUserById', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('detaches FK references, unlinks auth_id, deletes auth user, and deletes public user', async () => {
    const calls = createFromMock()
    mockDeleteAuthUser.mockResolvedValueOnce({ data: {}, error: null })

    const res = await deleteUserById(145, 'actor-auth')

    expect(res).toEqual({ success: true, error: null, status: 200 })
    expect(mockDeleteAuthUser).toHaveBeenCalledWith('auth-145')

    // Verify FK references were detached before deletion
    expect(calls).toContainEqual({
      op: 'update',
      table: 'car_reports',
      payload: { verified_by: null },
      col: 'verified_by',
      val: 'auth-145',
    })
    expect(calls).toContainEqual({
      op: 'update',
      table: 'qddr_reports',
      payload: { reported_by: null },
      col: 'reported_by',
      val: 145,
    })
    expect(calls).toContainEqual({
      op: 'update',
      table: 'audit_logs',
      payload: { user_id: null },
      col: 'user_id',
      val: 145,
    })
    expect(calls).toContainEqual({
      op: 'delete',
      table: 'notifications',
      col: 'user_id',
      val: 145,
    })

    // Verify auth_id was unlinked prior to deleting auth user and users row was deleted
    expect(calls).toContainEqual({
      op: 'update',
      table: 'users',
      payload: { auth_id: null },
      col: 'id',
      val: 145,
    })
    expect(calls).toContainEqual({
      op: 'delete',
      table: 'users',
      col: 'id',
      val: 145,
    })
  })

  it('still deletes public user row when Supabase Auth reports user_not_found (404)', async () => {
    const calls = createFromMock()
    mockDeleteAuthUser.mockResolvedValueOnce({
      data: null,
      error: { message: 'User not found', status: 404, code: 'user_not_found' },
    })

    const res = await deleteUserById(145, 'actor-auth')

    expect(res).toEqual({ success: true, error: null, status: 200 })
    expect(calls).toContainEqual({
      op: 'delete',
      table: 'users',
      col: 'id',
      val: 145,
    })
  })

  it('restores auth_id and returns 500 when Supabase Auth fails with a non-404 error', async () => {
    const calls = createFromMock()
    mockDeleteAuthUser.mockResolvedValueOnce({
      data: null,
      error: { message: 'Database error deleting user', status: 500 },
    })

    const res = await deleteUserById(145, 'actor-auth')

    expect(res).toEqual({ success: false, error: 'Database error deleting user', status: 500 })
    expect(calls).toContainEqual({
      op: 'update',
      table: 'users',
      payload: { auth_id: 'auth-145' },
      col: 'id',
      val: 145,
    })
    expect(calls.some((c) => c.op === 'delete' && c.table === 'users')).toBe(false)
  })

  it('deletes orphaned public user rows whose auth_id is already null', async () => {
    const calls = createFromMock({
      userRow: {
        id: 145,
        first_name: 'Mix',
        last_name: 'Montoya',
        user_name: 'mmontoya',
        email: 'mix@gmail.com',
        auth_id: null,
        position_id: 2,
      },
    })

    const res = await deleteUserById(145, 'actor-auth')

    expect(res).toEqual({ success: true, error: null, status: 200 })
    expect(mockDeleteAuthUser).not.toHaveBeenCalled()
    expect(calls).toContainEqual({
      op: 'delete',
      table: 'users',
      col: 'id',
      val: 145,
    })
  })
})
