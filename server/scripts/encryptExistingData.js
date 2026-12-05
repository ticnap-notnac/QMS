/**
 * One-time idempotent migration script to encrypt existing plaintext rows in:
 * - users (contact_number)
 * - car_reports (details_of_nonconformance, root_cause_analysis, corrective_action, preventive_action, verification_notes)
 * - qddr_reports (reason_of_discrepancy, corrective_action, preventive_action)
 *
 * Usage:
 *   node scripts/encryptExistingData.js --dry-run
 *   node scripts/encryptExistingData.js
 *
 * Requires DB_ENCRYPTION_KEY and SUPABASE_SERVICE_ROLE_KEY in server/.env.
 */
import 'dotenv/config'
import { supabase } from '../lib/supabase.js'
import {
  isEncryptionEnabled,
  isEncryptedValue,
  encryptValue,
  USER_ENCRYPTED_FIELDS,
  CAR_ENCRYPTED_FIELDS,
  QDDR_ENCRYPTED_FIELDS,
} from '../utils/crypto.js'

const isDryRun = process.argv.includes('--dry-run')

async function migrateTable(tableName, fields) {
  const selectCols = ['id', ...fields].join(', ')
  const { data: rows, error } = await supabase.from(tableName).select(selectCols).limit(5000)

  if (error) {
    throw new Error(`Failed reading ${tableName}: ${error.message}`)
  }

  let updatedRows = 0
  let skippedRows = 0

  for (const row of rows || []) {
    const patch = {}
    for (const field of fields) {
      const val = row[field]
      if (val !== null && val !== undefined && val !== '' && !isEncryptedValue(String(val))) {
        patch[field] = encryptValue(String(val))
      }
    }

    if (Object.keys(patch).length === 0) {
      skippedRows += 1
      continue
    }

    if (!isDryRun) {
      const { error: updateErr } = await supabase
        .from(tableName)
        .update(patch)
        .eq('id', row.id)

      if (updateErr) {
        console.error(`[${tableName}] Failed updating id=${row.id}: ${updateErr.message}`)
        continue
      }
    }
    updatedRows += 1
  }

  console.log(
    `[${tableName}] ${isDryRun ? 'Would encrypt' : 'Encrypted'} ${updatedRows} row(s), skipped ${skippedRows} already-encrypted/empty row(s).`
  )
}

async function main() {
  if (!isEncryptionEnabled()) {
    console.error('Error: DB_ENCRYPTION_KEY is not set in server/.env. Aborting.')
    process.exit(1)
  }

  console.log(isDryRun ? 'Running in DRY-RUN mode (no DB writes)...' : 'Starting live encryption migration...')

  await migrateTable('users', USER_ENCRYPTED_FIELDS)
  await migrateTable('car_reports', CAR_ENCRYPTED_FIELDS)
  await migrateTable('qddr_reports', QDDR_ENCRYPTED_FIELDS)

  console.log('Migration complete.')
}

main().catch((err) => {
  console.error('Migration failed:', err.message)
  process.exit(1)
})
