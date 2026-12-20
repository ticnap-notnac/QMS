import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'

vi.mock('../lib/supabase.js', () => ({
  hasServiceRole: false,
  supabase: {
    auth: {
      getUser: vi.fn(),
    },
    from: vi.fn(),
  },
}))

vi.mock('../controllers/system/logController.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    logClientError: (_req, res) => res.status(200).json({ ok: true }),
  }
})

import app from '../index.js'

describe('Pre-Deployment Security Hardening', () => {
  it('blocks removed GET /api/test-email endpoint', async () => {
    const res = await request(app).get('/api/test-email?to=attacker@example.com')
    expect([401, 404]).toContain(res.status)
  })

  it('requires authentication on GET /api/car and GET /api/qddr', async () => {
    const carRes = await request(app).get('/api/car')
    const qddrRes = await request(app).get('/api/qddr')
    expect(carRes.status).toBe(401)
    expect(qddrRes.status).toBe(401)
  })

  it('rate-limits unauthenticated POST /api/logs/client-error after 20 requests', async () => {
    let lastStatus = 200
    for (let i = 0; i < 21; i += 1) {
      const res = await request(app)
        .post('/api/logs/client-error')
        .set('X-Forwarded-For', '203.0.113.55')
        .send({ message: `probe ${i}` })
      lastStatus = res.status
    }
    expect(lastStatus).toBe(429)
  })
})
