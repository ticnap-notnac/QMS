import { getRequestActor } from '../../lib/requestUtils.js'
import logger from '../../utils/logger.js'
import { writeAudit } from '../../lib/audit.js'
import { isAdminOrSuperAdminRole } from '../../utils/roleUtils.js'
import { clearAllRbacCache } from '../../lib/authCache.js'
import {
  fetchAllRoles,
  fetchRoleById,
  insertRole,
  updateRole,
  updateRolePermissions,
  removeRole,
  auditRoleDelete,
  auditRoleUpdate
} from '../../services/admin/roleService.js'

// ─── Privilege Escalation Guard ──────────────────────────────────────────────

const RESTRICTED_ADMIN_PAGES = new Set(['admin_panel'])
const RESTRICTED_ADMIN_RIGHTS = new Set(['manage_users', 'manage_roles'])

export function validateAssignablePermissions(permissions, actorRoleName, actorPermissions = null) {
  if (!permissions || typeof permissions !== 'object') return null
  if (isAdminOrSuperAdminRole(actorRoleName)) return null

  const requestedPages = Array.isArray(permissions.pages) ? permissions.pages : []
  const requestedRights = Array.isArray(permissions.rights) ? permissions.rights : []

  const actorPages = new Set(Array.isArray(actorPermissions?.pages) ? actorPermissions.pages : [])
  const actorRights = new Set(Array.isArray(actorPermissions?.rights) ? actorPermissions.rights : [])

  for (const page of requestedPages) {
    if (RESTRICTED_ADMIN_PAGES.has(page)) {
      return `Only Administrators can grant "${page}" page access.`
    }
    if (!actorPages.has(page)) {
      return `You cannot grant "${page}" page access that you do not hold.`
    }
  }

  for (const right of requestedRights) {
    if (RESTRICTED_ADMIN_RIGHTS.has(right)) {
      return `Only Administrators can grant the "${right}" permission.`
    }
    if (!actorRights.has(right)) {
      return `You cannot grant the "${right}" permission that you do not hold.`
    }
  }

  return null
}

// ─── Handlers ─────────────────────────────────────────────────────────────────

export async function getRoles(_req, res) {
  const { data, error } = await fetchAllRoles()

  if (error) return res.status(500).json({ error: error.message })

  return res.json(data ?? [])
}

export async function createRole(req, res) {
  const { roleName, permissions } = req.body ?? {}
  const actorRoleName = req.dbUser?.role_name || ''

  if (!roleName || !String(roleName).trim()) {
    return res.status(400).json({ error: 'Role name is required.' })
  }

  const trimmedRoleName = String(roleName).trim()

  // SEC-07: Non-admins cannot create Administrator roles or grant privileged/unheld permissions
  if (isAdminOrSuperAdminRole(trimmedRoleName) && !isAdminOrSuperAdminRole(actorRoleName)) {
    return res.status(403).json({ error: 'Only Administrators can create Administrator roles.' })
  }

  const escalationError = validateAssignablePermissions(permissions, actorRoleName, req.dbUser?.permissions)
  if (escalationError) {
    return res.status(403).json({ error: escalationError })
  }

  const { data, error } = await insertRole(trimmedRoleName, permissions)

  if (error) return res.status(500).json({ error: error.message })
  clearAllRbacCache()

  const userAuthId = getRequestActor(req)
  try {
    await writeAudit({
      source: 'roles',
      action: 'role_create',
      userAuthId,
      details: { role_name: trimmedRoleName }
    })
  } catch (auditErr) {
    logger.warn('Failed to record role_create audit log:', auditErr?.message || auditErr)
  }

  return res.json(data ?? [])
}

export async function deleteRole(req, res) {
  const { id } = req.params

  const { data: existing, error: fetchError } = await fetchRoleById(id)
  if (fetchError) return res.status(500).json({ error: fetchError.message })
  if (!existing) return res.status(404).json({ error: 'Role not found.' })

  // SEC-07: Built-in Administrator roles cannot be deleted
  if (isAdminOrSuperAdminRole(existing.role_name)) {
    return res.status(403).json({ error: 'System administrator roles cannot be deleted.' })
  }

  const { error } = await removeRole(id)
  if (error) return res.status(500).json({ error: error.message })
  clearAllRbacCache()

  // Fire-and-forget audit — failure must not affect the HTTP response
  const userAuthId = getRequestActor(req)
  auditRoleDelete({ userAuthId, role: existing })

  return res.json({ success: true })
}

export async function putRole(req, res) {
  const { id } = req.params
  const { roleName } = req.body ?? {}
  const actorRoleName = req.dbUser?.role_name || ''

  if (!roleName || !String(roleName).trim()) {
    return res.status(400).json({ error: 'Role name is required.' })
  }

  const { data: existing, error: fetchError } = await fetchRoleById(id)
  if (fetchError) return res.status(500).json({ error: fetchError.message })
  if (!existing) return res.status(404).json({ error: 'Role not found.' })

  // SEC-07: Non-admins cannot modify existing Administrator roles
  if (isAdminOrSuperAdminRole(existing.role_name) && !isAdminOrSuperAdminRole(actorRoleName)) {
    return res.status(403).json({ error: 'Only Administrators can modify Administrator roles.' })
  }

  // SEC-07: Non-admins cannot rename a role to an Administrator role
  const trimmedRoleName = String(roleName).trim()
  if (isAdminOrSuperAdminRole(trimmedRoleName) && !isAdminOrSuperAdminRole(actorRoleName)) {
    return res.status(403).json({ error: 'Only Administrators can rename a role to an Administrator role.' })
  }

  const { data, error } = await updateRole(id, trimmedRoleName)
  if (error) return res.status(500).json({ error: error.message })
  clearAllRbacCache()

  const userAuthId = getRequestActor(req)
  auditRoleUpdate({ userAuthId, role: data?.[0] })

  return res.json(data ?? [])
}

export async function putRolePermissions(req, res) {
  const { id } = req.params
  const { permissions } = req.body ?? {}
  const actorRoleName = req.dbUser?.role_name || ''

  if (!permissions || typeof permissions !== 'object') {
    return res.status(400).json({ error: 'Permissions object is required.' })
  }

  const { data: existing, error: fetchError } = await fetchRoleById(id)
  if (fetchError) return res.status(500).json({ error: fetchError.message })
  if (!existing) return res.status(404).json({ error: 'Role not found.' })

  // SEC-07: Non-admins cannot modify Administrator role permissions or escalate privileges
  if (isAdminOrSuperAdminRole(existing.role_name) && !isAdminOrSuperAdminRole(actorRoleName)) {
    return res.status(403).json({ error: 'Only Administrators can modify Administrator role permissions.' })
  }

  const escalationError = validateAssignablePermissions(permissions, actorRoleName, req.dbUser?.permissions)
  if (escalationError) {
    return res.status(403).json({ error: escalationError })
  }

  const { data, error } = await updateRolePermissions(id, permissions)
  if (error) return res.status(500).json({ error: error.message })
  clearAllRbacCache()

  const userAuthId = getRequestActor(req)
  auditRoleUpdate({ userAuthId, role: data?.[0] })

  return res.json(data?.[0] ?? data ?? {})
}

export async function putRolePositions(req, res) {
  const { id } = req.params
  const { positionIds } = req.body ?? {}
  const actorAuthId = getRequestActor(req)
  const actorRoleName = req.dbUser?.role_name || ''

  const { data: existing, error: fetchError } = await fetchRoleById(id)
  if (fetchError) return res.status(500).json({ error: fetchError.message })
  if (!existing) return res.status(404).json({ error: 'Role not found.' })

  // SEC-07: Non-admins cannot modify Administrator role positions
  if (isAdminOrSuperAdminRole(existing.role_name) && !isAdminOrSuperAdminRole(actorRoleName)) {
    return res.status(403).json({ error: 'Only Administrators can modify Administrator role positions.' })
  }

  const { assignPositionsToRole } = await import('../../services/admin/positionService.js')
  const result = await assignPositionsToRole({ roleId: Number(id), positionIds: positionIds || [], actorAuthId })

  if (result.error) return res.status(500).json({ error: result.error.message || result.error })
  clearAllRbacCache()
  return res.json({ success: true })
}
