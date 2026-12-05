import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  encryptValue,
  decryptValue,
  encryptFields,
  decryptFields,
  decryptRows,
  isEncryptedValue,
  generateEncryptionKey,
  parseKeyBuffer,
  CAR_ENCRYPTED_FIELDS,
  QDDR_ENCRYPTED_FIELDS,
  USER_ENCRYPTED_FIELDS,
} from '../utils/crypto.js'

describe('AES-256-GCM Field-Level Encryption Utility', () => {
  const originalKey = process.env.DB_ENCRYPTION_KEY
  const originalEnv = process.env.NODE_ENV

  beforeEach(() => {
    process.env.DB_ENCRYPTION_KEY = generateEncryptionKey()
    process.env.NODE_ENV = 'test'
  })

  afterEach(() => {
    if (originalKey === undefined) delete process.env.DB_ENCRYPTION_KEY
    else process.env.DB_ENCRYPTION_KEY = originalKey

    if (originalEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalEnv
  })

  it('encrypts and decrypts strings round-trip with a 64-char hex key', () => {
    const plaintext = 'Leaking drum found in Warehouse Bay 3 — batch #8841'
    const ciphertext = encryptValue(plaintext)

    expect(ciphertext).not.toBe(plaintext)
    expect(isEncryptedValue(ciphertext)).toBe(true)
    expect(decryptValue(ciphertext)).toBe(plaintext)
  })

  it('supports a 32-byte base64 key as well as hex', () => {
    const hexKey = generateEncryptionKey()
    const base64Key = Buffer.from(hexKey, 'hex').toString('base64')
    process.env.DB_ENCRYPTION_KEY = base64Key

    expect(parseKeyBuffer(base64Key).length).toBe(32)
    const encrypted = encryptValue('09171234567')
    expect(decryptValue(encrypted)).toBe('09171234567')
  })

  it('uses a unique random IV so identical plaintexts produce distinct ciphertexts', () => {
    const a = encryptValue('Same narrative text')
    const b = encryptValue('Same narrative text')

    expect(a).not.toBe(b)
    expect(decryptValue(a)).toBe('Same narrative text')
    expect(decryptValue(b)).toBe('Same narrative text')
  })

  it('is idempotent when encryptValue is called on already-encrypted data', () => {
    const once = encryptValue('Sensitive CAPA plan')
    const twice = encryptValue(once)

    expect(twice).toBe(once)
    expect(decryptValue(twice)).toBe('Sensitive CAPA plan')
  })

  it('gracefully returns legacy plaintext values unchanged on decrypt', () => {
    expect(decryptValue('Legacy unencrypted description')).toBe('Legacy unencrypted description')
    expect(decryptValue(null)).toBe(null)
    expect(decryptValue(undefined)).toBe(undefined)
    expect(decryptValue('')).toBe('')
  })

  it('encrypts and decrypts only targeted fields on record objects and preserves partial updates', () => {
    const car = {
      id: 42,
      reference_no: 'CAR-2026-001',
      details_of_nonconformance: 'Broken pallet seal',
      root_cause_analysis: 'Forklift tine misaligned',
    }

    const encrypted = encryptFields(car, CAR_ENCRYPTED_FIELDS)
    expect(encrypted.id).toBe(42)
    expect(encrypted.reference_no).toBe('CAR-2026-001')
    expect(isEncryptedValue(encrypted.details_of_nonconformance)).toBe(true)
    expect(isEncryptedValue(encrypted.root_cause_analysis)).toBe(true)
    expect('corrective_action' in encrypted).toBe(false)

    const decrypted = decryptFields(encrypted, CAR_ENCRYPTED_FIELDS)
    expect(decrypted).toEqual(car)
  })

  it('decrypts arrays of rows with decryptRows', () => {
    const rows = [
      encryptFields({ id: 1, reason_of_discrepancy: 'Wet carton', corrective_action: 'Repack' }, QDDR_ENCRYPTED_FIELDS),
      encryptFields({ id: 2, reason_of_discrepancy: 'Short pack', corrective_action: 'Credit memo' }, QDDR_ENCRYPTED_FIELDS),
    ]
    const decrypted = decryptRows(rows, QDDR_ENCRYPTED_FIELDS)
    expect(decrypted[0].reason_of_discrepancy).toBe('Wet carton')
    expect(decrypted[1].corrective_action).toBe('Credit memo')
  })

  it('handles tampered ciphertext safely without crashing', () => {
    const encrypted = encryptValue('09171234567')
    const tampered = encrypted.slice(0, -4) + 'AAAA'
    expect(decryptValue(tampered)).toBe(tampered)
  })

  it('throws in production if DB_ENCRYPTION_KEY is missing', () => {
    delete process.env.DB_ENCRYPTION_KEY
    process.env.NODE_ENV = 'production'

    expect(() => encryptValue('09171234567')).toThrow(/DB_ENCRYPTION_KEY/)
  })

  it('exports expected field lists', () => {
    expect(USER_ENCRYPTED_FIELDS).toContain('contact_number')
    expect(CAR_ENCRYPTED_FIELDS).toContain('details_of_nonconformance')
    expect(QDDR_ENCRYPTED_FIELDS).toContain('reason_of_discrepancy')
  })
})
