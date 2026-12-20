import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

function listRouteFilesRecursive(dir, prefix = '') {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const results = []
  for (const entry of entries) {
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      results.push(...listRouteFilesRecursive(path.join(dir, entry.name), relPath))
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      results.push(relPath)
    }
  }
  return results
}

export function getDebug(_req, res) {
  // do not return the key itself; only whether it's present
  const hasService = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY)
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || null

  // list route files for convenience
  let routes
  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url))
    const routesDir = path.join(__dirname, '../../routes')
    routes = listRouteFilesRecursive(routesDir)
  } catch (err) {
    console.error('Error reading routes directory:', err)
    routes = []
  }

  return res.json({ hasServiceRole: hasService, supabaseUrl, routes })
}
