import { describe, it, expect, vi, afterEach } from 'vitest'

vi.mock('@/utils/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } })
    }
  }
}))

import { request } from './api.js'

describe('api.js non-JSON error handling', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sanitizes HTML / non-JSON 502 error responses instead of throwing SyntaxError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 502,
      headers: { get: () => 'text/html' },
      text: async () => '<html><body>502 Bad Gateway</body></html>'
    })

    await expect(request('/health')).rejects.toThrow()
    try {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: false,
        status: 502,
        headers: { get: () => 'text/html' },
        text: async () => '<html><body>502 Bad Gateway</body></html>'
      })
      await request('/health')
    } catch (err) {
      expect(err).not.toBeInstanceOf(SyntaxError)
      expect(err.message).not.toMatch(/Unexpected token/i)
    }
  })

  it('formats JSON string error payloads cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 400,
      headers: { get: () => 'text/plain' },
      text: async () => JSON.stringify({ error: 'Custom validation error' })
    })

    await expect(request('/health')).rejects.toThrow('Custom validation error')
  })
})
