import { describe, it, expect, vi } from 'vitest'

vi.mock('../lib/supabase.js', () => ({
  supabase: {}
}))

import {
  isBlockedIp,
  assertSafeWebhookUrl
} from '../services/integrations/integrationService.js'

describe('Integration Webhook SSRF Protection', () => {
  it('blocks loopback, private, link-local, metadata, and IPv4-mapped IPv6 addresses', () => {
    const blocked = [
      '127.0.0.1',
      '127.255.255.254',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.1',
      '169.254.169.254',
      '0.0.0.0',
      '100.64.0.1',
      '224.0.0.1',
      '::1',
      '::',
      'fc00::1',
      'fd12::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:10.0.0.5'
    ]
    for (const ip of blocked) {
      expect(isBlockedIp(ip), `Expected ${ip} to be blocked`).toBe(true)
    }
  })

  it('allows public IPv4 and IPv6 addresses', () => {
    const allowed = ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946']
    for (const ip of allowed) {
      expect(isBlockedIp(ip), `Expected ${ip} to be allowed`).toBe(false)
    }
  })

  it('rejects localhost, internal hostnames, private IPs, and non-http protocols', async () => {
    const badUrls = [
      'http://127.0.0.1:3000/hook',
      'http://localhost:8080/hook',
      'http://169.254.169.254/latest/meta-data/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'http://10.0.0.15/internal',
      'http://192.168.1.10/admin',
      'http://[::1]:3000/hook',
      'file:///etc/passwd',
      'https://user:pass@example.com/hook'
    ]
    for (const url of badUrls) {
      await expect(assertSafeWebhookUrl(url, { resolveDns: false }), `Expected ${url} to reject`).rejects.toThrow()
    }
  })

  it('allows public URLs and the built-in loopback simulator receiver', async () => {
    await expect(
      assertSafeWebhookUrl('https://93.184.216.34/webhooks/resq', { resolveDns: false })
    ).resolves.toBe('https://93.184.216.34/webhooks/resq')

    await expect(
      assertSafeWebhookUrl('http://localhost:3000/api/v1/external/simulator/webhook-receiver', { resolveDns: false })
    ).resolves.toBe('http://localhost:3000/api/v1/external/simulator/webhook-receiver')
  })
})
