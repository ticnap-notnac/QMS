import zlib from 'zlib'

const MIN_COMPRESS_BYTES = 1024

/**
 * Lightweight zero-dependency gzip compression middleware for JSON API responses >= 1 KB.
 */
export function compressionMiddleware(req, res, next) {
  const acceptEncoding = String(req.headers['accept-encoding'] || '')
  if (!acceptEncoding.includes('gzip')) {
    return next()
  }

  const originalJson = res.json.bind(res)
  res.json = function compressedJson(payload) {
    if (res.headersSent || res.getHeader('Content-Encoding')) {
      return originalJson(payload)
    }

    const jsonStr = JSON.stringify(payload)
    if (!jsonStr || Buffer.byteLength(jsonStr, 'utf8') < MIN_COMPRESS_BYTES) {
      return originalJson(payload)
    }

    try {
      const compressed = zlib.gzipSync(jsonStr)
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Content-Encoding', 'gzip')
      res.setHeader('Vary', 'Accept-Encoding')
      res.setHeader('Content-Length', compressed.length)
      return res.end(compressed)
    } catch {
      return originalJson(payload)
    }
  }

  next()
}
