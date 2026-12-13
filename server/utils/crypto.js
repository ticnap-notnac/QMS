import crypto from 'crypto'
import logger from './logger.js'

const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const AUTH_TAG_LENGTH = 16
const ENCRYPTED_PREFIX = 'enc:v1:'

export const USER_ENCRYPTED_FIELDS = ['contact_number']

export const CAR_ENCRYPTED_FIELDS = [
  'details_of_nonconformance',
  'root_cause_analysis',
  'corrective_action',
  'preventive_action',
  'verification_notes',
]

export const QDDR_ENCRYPTED_FIELDS = [
  'reason_of_discrepancy',
  'corrective_action',
  'preventive_action',
]

let warnedMissingKey = false

/**
 * Parses a 32-byte key from a 64-char hex string or a base64 string.
 * @param {string} rawKey
 * @returns {Buffer}
 */
export function parseKeyBuffer(rawKey) {
  const trimmed = String(rawKey || '').trim()
  if (!trimmed) {
    throw new Error('DB_ENCRYPTION_KEY is empty.')
  }

  // 64 hex chars = 32 bytes
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex')
  }

  // Otherwise try base64
  const buf = Buffer.from(trimmed, 'base64')
  if (buf.length === 32) {
    return buf
  }

  throw new Error(
    'Invalid DB_ENCRYPTION_KEY format. Expected a 64-character hex string or a 32-byte base64 string.'
  )
}

let cachedRawKey = null
let cachedKeyBuffer = null

function resolveKey() {
  const raw = process.env.DB_ENCRYPTION_KEY
  if (!raw || !String(raw).trim()) {
    cachedRawKey = null
    cachedKeyBuffer = null
    if (process.env.NODE_ENV === 'production') {
      throw new Error('DB_ENCRYPTION_KEY must be configured in production.')
    }
    if (!warnedMissingKey) {
      warnedMissingKey = true
      logger.warn(
        '[crypto] DB_ENCRYPTION_KEY is not set; field-level encryption is bypassed in non-production mode.'
      )
    }
    return null
  }
  if (raw === cachedRawKey && cachedKeyBuffer) {
    return cachedKeyBuffer
  }
  cachedKeyBuffer = parseKeyBuffer(raw)
  cachedRawKey = raw
  return cachedKeyBuffer
}

export function isEncryptionEnabled() {
  return Boolean(process.env.DB_ENCRYPTION_KEY && String(process.env.DB_ENCRYPTION_KEY).trim())
}

export function isEncryptedValue(value) {
  return typeof value === 'string' && value.startsWith(ENCRYPTED_PREFIX)
}

/**
 * Generates a cryptographically strong 256-bit (32-byte) hex encryption key.
 * @returns {string}
 */
export function generateEncryptionKey() {
  return crypto.randomBytes(32).toString('hex')
}

/**
 * Encrypts a single string value with AES-256-GCM.
 * Null, undefined, empty strings, and already-encrypted values are returned unchanged.
 * @param {string|null|undefined} value
 * @returns {string|null|undefined}
 */
export function encryptValue(value) {
  if (value === null || value === undefined || value === '') {
    return value
  }
  const str = String(value)
  if (isEncryptedValue(str)) {
    return str
  }

  const key = resolveKey()
  if (!key) {
    return str
  }

  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  })
  const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()

  return `${ENCRYPTED_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`
}

/**
 * Decrypts a single AES-256-GCM value formatted as `enc:v1:<iv>:<tag>:<ciphertext>`.
 * Legacy plaintext values (without the prefix) are returned unchanged.
 * @param {string|null|undefined} value
 * @returns {string|null|undefined}
 */
export function decryptValue(value) {
  if (value === null || value === undefined || value === '') {
    return value
  }
  if (typeof value !== 'string' || !isEncryptedValue(value)) {
    return value
  }

  const key = resolveKey()
  if (!key) {
    return value
  }

  try {
    const payload = value.slice(ENCRYPTED_PREFIX.length)
    const parts = payload.split(':')
    if (parts.length !== 3) {
      throw new Error('Malformed encrypted payload.')
    }

    const [ivB64, tagB64, dataB64] = parts
    const iv = Buffer.from(ivB64, 'base64')
    const authTag = Buffer.from(tagB64, 'base64')
    const ciphertext = Buffer.from(dataB64, 'base64')

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    })
    decipher.setAuthTag(authTag)

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()])
    return decrypted.toString('utf8')
  } catch (err) {
    logger.error(`[crypto] Failed to decrypt field value: ${err.message}`)
    return value
  }
}

/**
 * Returns a shallow clone of `record` with the specified fields encrypted.
 * Only keys present on `record` are processed, making it safe for partial updates.
 * @template {Record<string, any>} T
 * @param {T} record
 * @param {string[]} fields
 * @returns {T}
 */
export function encryptFields(record, fields) {
  if (!record || typeof record !== 'object') return record
  const copy = { ...record }
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(copy, field)) {
      copy[field] = encryptValue(copy[field])
    }
  }
  return copy
}

/**
 * Returns a shallow clone of `record` with the specified fields decrypted.
 * @template {Record<string, any>} T
 * @param {T} record
 * @param {string[]} fields
 * @returns {T}
 */
export function decryptFields(record, fields) {
  if (!record || typeof record !== 'object') return record
  const copy = { ...record }
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(copy, field)) {
      copy[field] = decryptValue(copy[field])
    }
  }
  return copy
}

/**
 * Decrypts the specified fields across an array of records.
 * @template {Record<string, any>} T
 * @param {T[]} rows
 * @param {string[]} fields
 * @returns {T[]}
 */
export function decryptRows(rows, fields) {
  if (!Array.isArray(rows)) return rows
  return rows.map((row) => decryptFields(row, fields))
}
