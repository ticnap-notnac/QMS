/**
 * Translates raw technical, database, RLS, or network error strings into
 * clear, user-friendly messages while preserving intentional validation errors.
 *
 * @param {Error|string|null|undefined} errOrMessage
 * @param {string} [fallback]
 * @returns {string}
 */
export function sanitizeErrorMessage(
  errOrMessage,
  fallback = 'We could not complete this action. Please try again.'
) {
  const raw =
    typeof errOrMessage === 'string'
      ? errOrMessage
      : errOrMessage?.message || ''
  const text = String(raw || '').trim()

  if (!text) return fallback

  if (/only gmail addresses are allowed/i.test(text)) {
    return 'Please use a Gmail address.'
  }

  if (/could not create the user account/i.test(text)) {
    return 'We could not create this user. Please check the details and try again.'
  }

  if (/profile record/i.test(text)) {
    return 'The account was created, but something went wrong while saving the user details. Please refresh and try again.'
  }

  if (/row-level security policy|permission denied for (table|relation|schema)/i.test(text)) {
    return 'You do not have permission to perform this action.'
  }

  if (/duplicate key value violates unique constraint/i.test(text)) {
    return 'This record already exists. Please use a different value.'
  }

  if (/violates foreign key constraint|still referenced from table/i.test(text)) {
    return 'This item is currently linked to other records and cannot be modified or removed.'
  }

  if (
    /^internal server error$/i.test(text) ||
    /database error/i.test(text) ||
    /violates .* constraint/i.test(text) ||
    /value too long for type/i.test(text) ||
    /syntax error at or near/i.test(text) ||
    /relation ".*" does not exist/i.test(text) ||
    /column ".*" does not exist/i.test(text) ||
    /^\s*<!doctype|^\s*<html/i.test(text)
  ) {
    return 'Something went wrong on our end. Please try again in a moment.'
  }

  if (
    /failed to fetch|networkerror|network request failed|load failed|econnrefused|bad gateway|service unavailable|gateway timeout/i.test(
      text
    )
  ) {
    return 'Unable to reach the server right now. Please check your connection and try again.'
  }

  return text
}

/**
 * A generic helper to translate raw error objects or strings into a safe, user-friendly fallback.
 *
 * @param {Error|string|null} err - The error caught from a try/catch or API.
 * @param {string} fallbackMessage - The user-friendly default message to display.
 * @returns {string} - The safe fallback message.
 */
export function friendlyError(err, fallbackMessage) {
  const raw = typeof err === 'string' ? err : err?.message
  if (raw && /network|failed to fetch|timeout|econnrefused|load failed/i.test(raw)) {
    return 'Unable to reach the server right now. Please check your connection and try again.'
  }
  return fallbackMessage
}
