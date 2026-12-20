import { request } from '@/lib/api'

export async function fetchJobStatus(jobId, queue) {
  const qs = queue ? `?queue=${encodeURIComponent(queue)}` : ''
  return await request(`/suggestions/job/${jobId}${qs}`)
}

/**
 * Polls a background CBR job with bounded retries across both network/server errors
 * and pending states, plus optional AbortSignal cancellation on unmount.
 */
export async function pollCbrJob(jobId, queue, { maxRetries = 20, intervalMs = 2500, signal } = {}) {
  let retries = 0
  let lastError = null

  while (retries < maxRetries) {
    if (signal?.aborted) {
      throw new Error('Suggestion polling was cancelled.')
    }

    await new Promise((resolve) => {
      const timer = setTimeout(resolve, intervalMs)
      if (signal) {
        signal.addEventListener('abort', () => {
          clearTimeout(timer)
          resolve()
        }, { once: true })
      }
    })

    if (signal?.aborted) {
      throw new Error('Suggestion polling was cancelled.')
    }

    retries += 1
    try {
      const status = await fetchJobStatus(jobId, queue)
      if (status?.state === 'completed') {
        return status.output
      }
      if (status?.state === 'failed' || status?.state === 'cancelled') {
        throw new Error('Background suggestion job failed. Please try again.')
      }
    } catch (err) {
      if (err?.message?.includes('Background suggestion job failed')) {
        throw err
      }
      lastError = err
    }
  }

  throw new Error(lastError?.message || 'Suggestion generation timed out. Please try again.')
}

export async function generateAiSuggestionFromText({
  description,
  rootCause = '',
  rcaMethod = '',
  issueType,
  deptName,
  reportType = 'CAR',
  previousSuggestions = []
}) {
  return await request('/suggestions/generate-text', {
    method: 'POST',
    body: JSON.stringify({
      description,
      rootCause,
      rcaMethod,
      issueType,
      deptName,
      reportType,
      previousSuggestions
    }),
  })
}

export async function classifyIssueTags(descriptionOrObj, reportType = 'CAR') {
  const isObj = descriptionOrObj && typeof descriptionOrObj === 'object'
  const description = isObj ? descriptionOrObj.description : descriptionOrObj
  const resolvedType = isObj ? (descriptionOrObj.type || descriptionOrObj.reportType || 'CAR') : reportType

  return await request('/suggestions/classify-tags', {
    method: 'POST',
    body: JSON.stringify({ description, reportType: resolvedType }),
  })
}

export async function classifyDiscrepancyTags({ description, type = 'CAR', reportType } = {}) {
  return await classifyIssueTags({ description, type: reportType || type })
}

export async function describeEvidenceWithAi(payload) {
  return await request('/suggestions/describe-evidence', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function scanBarcodeOrLabel(payload) {
  return await request('/suggestions/scan-label', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
