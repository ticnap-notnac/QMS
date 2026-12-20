// src/service/UserService.js
import crypto from 'crypto'
import { hasServiceRole, supabase } from '../../lib/supabase.js'
import { writeAudit } from '../../lib/audit.js'
import { isAdminRole } from '../../utils/roleUtils.js'
import { invalidateRbacCache } from '../../lib/authCache.js'
import { sendNewUserCredentialsEmail, getPrimaryFrontendUrl } from '../system/emailService.js'
import { encryptValue, decryptValue, decryptFields, USER_ENCRYPTED_FIELDS } from '../../utils/crypto.js'

/**
 * Fetches all users enriched with role, department, site, and team leader information.
 * @returns {Promise<{ data: object[]|null, error: string|null }>} A promise that resolves to an object containing either the enriched user data array or an error message.
 */
export async function fetchAllUsers({ actorRoleName, actorSiteId, includePii = false } = {}) {
  const isActorAdmin = isAdminRole(actorRoleName)
  const canSeePii = isActorAdmin || Boolean(includePii)
  let usersQuery = supabase
    .from('users')
    .select('id, first_name, last_name, user_name, email, contact_number, role_id, department_id, auth_id, created_at, status, site_id, position_id')
    .order('created_at', { ascending: false })
    .limit(1000)

  // SEC-15: Scope by site for non-administrators
  if (!isActorAdmin && actorSiteId) {
    usersQuery = usersQuery.or(`site_id.eq.${actorSiteId},site_id.is.null`)
  }

  const [usersResult, rolesResult, departmentsResult, sitesResult] = await Promise.all([
    usersQuery,
    supabase.from('roles').select('id, role_name'),
    supabase.from('departments').select('id, department_name'),
    supabase.from('sites').select('id, site_name, site_code'),
  ])

  if (usersResult.error) {
    return { data: null, error: usersResult.error.message }
  }

  const roleMap = new Map(
    (rolesResult.data || []).map((r) => [String(r.id), r.role_name])
  )
  const departmentMap = new Map(
    (departmentsResult.data || []).map((d) => [String(d.id), d.department_name])
  )
  const siteMap = new Map(
    (sitesResult.data || []).map((s) => [String(s.id), { site_name: s.site_name, site_code: s.site_code }])
  )

  const allRows = usersResult.data || []

  const data = allRows.map((user) => {
    const base = canSeePii
      ? decryptFields(user, USER_ENCRYPTED_FIELDS)
      : { ...user, email: undefined, contact_number: undefined }

    return {
      ...base,
      // SEC-15: Do not leak internal auth_id to non-administrators
      auth_id: isActorAdmin ? user.auth_id : undefined,
      role_name: roleMap.get(String(user.role_id)) || null,
      department_name: departmentMap.get(String(user.department_id)) || null,
      site_name: siteMap.get(String(user.site_id))?.site_name || null,
      site_code: siteMap.get(String(user.site_id))?.site_code || null,
    }
  })

  return { data, error: null }
}

/**
 * Creates a new user in Supabase Auth and links it to a public user profile.
 */
export async function createUserWithAuth({ firstName, lastName, email, password, userName, contactNumber, roleId, departmentId, siteId, positionId }) {
  const describeAuthCreateError = (authError) => {
    const message = String(authError?.message || '').toLowerCase()
    const code = String(authError?.code || '').toLowerCase()

    if (
      code === 'user_already_exists' ||
      authError?.status === 409 ||
      message.includes('already registered') ||
      message.includes('already exists') ||
      message.includes('duplicate')
    ) {
      return {
        status: 409,
        error: 'This email is already tied to another account. Please use a different Gmail address.',
      }
    }

    if (message.includes('password') && message.includes('least')) {
      return {
        status: 400,
        error: 'The password is too short. Please use at least 6 characters.',
      }
    }

    if (message.includes('email') && message.includes('invalid')) {
      return {
        status: 400,
        error: 'Please enter a valid Gmail address.',
      }
    }

    if (message.includes('user metadata') || message.includes('metadata')) {
      return {
        status: 400,
        error: 'We could not save the user details. Please check the name, role, department, and site values.',
      }
    }

    if (message.includes('database error') || (authError?.status && authError.status >= 500)) {
      return {
        status: 500,
        error: 'We could not create this user account right now. Please double-check the entered details and try again.',
      }
    }

    return {
      status: authError?.status || 400,
      error: 'We could not create this user. Please check the entered details and try again.',
    }
  }

  const describeProfileError = (profileError) => {
    const message = String(profileError?.message || '').toLowerCase()
    const code = String(profileError?.code || '').toLowerCase()

    if (code === '23502' || message.includes('not-null')) {
      if (message.includes('contact_number')) {
        return {
          status: 422,
          error: 'The contact number field is still required in the database. It should be optional, so please apply the contact-number update.',
        }
      }

      return {
        status: 422,
        error: 'One of the required user details is missing in the database setup. Please check the user table fields.',
      }
    }

    if (code === '23503' || message.includes('foreign key')) {
      return {
        status: 422,
        error: 'One of the selected values is not available in the database. Please choose a valid role, department, site, or team leader.',
      }
    }

    if (code === '42501' || message.includes('permission denied') || message.includes('rls')) {
      return {
        status: 403,
        error: 'The system is not allowed to save this user details right now. Please contact support.',
      }
    }

    return {
      status: 500,
      error: 'The account was created, but we could not save the user details. Please refresh and try again.',
    }
  }

  if (!hasServiceRole) {
    return {
      authUser: null,
      profile: null,
      error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY. User creation is disabled until that key is configured.',
      status: 503,
    }
  }

  const encryptedContactNumber = contactNumber ? encryptValue(contactNumber) : null

  const adminRes = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      first_name: firstName,
      last_name: lastName,
      user_name: userName,
      contact_number: encryptedContactNumber,
      role_id: roleId ? Number(roleId) : null,
      department_id: departmentId ? Number(departmentId) : null,
      site_id: siteId ? Number(siteId) : null,
      position_id: positionId ? Number(positionId) : null,
    },
  })
  const authData = adminRes.data
  const authError = adminRes.error

  if (authError || !authData?.user) {
    const normalized = describeAuthCreateError(authError)
    return { authUser: null, profile: null, error: normalized.error, status: normalized.status }
  }

  const profileUpdates = {}
  if (siteId) profileUpdates.site_id = Number(siteId)
  if (roleId) profileUpdates.role_id = Number(roleId)
  if (departmentId) profileUpdates.department_id = Number(departmentId)
  if (positionId) profileUpdates.position_id = Number(positionId)
  if (encryptedContactNumber) profileUpdates.contact_number = encryptedContactNumber
  if (userName) profileUpdates.user_name = userName

  if (Object.keys(profileUpdates).length > 0) {
    const { error: updateErr } = await supabase.from('users').update(profileUpdates).eq('auth_id', authData.user.id)
    if (updateErr) {
      await supabase.auth.admin.deleteUser(authData.user.id).catch(() => {})
      return { authUser: null, profile: null, error: updateErr.message || 'Failed to populate user profile.', status: 500 }
    }
  }

  let { data: profileData, error: profileError } = await supabase
    .from('users')
    .select('id, first_name, last_name, email, contact_number, role_id, department_id, auth_id, site_id, position_id')
    .eq('auth_id', authData.user.id)
    .maybeSingle()

  if (!profileData && !profileError) {
    const { data: createdProfile, error: insertErr } = await supabase
      .from('users')
      .insert([{
        auth_id: authData.user.id,
        email: email,
        first_name: firstName,
        last_name: lastName,
        user_name: userName,
        contact_number: encryptedContactNumber,
        role_id: roleId ? Number(roleId) : null,
        department_id: departmentId ? Number(departmentId) : null,
        site_id: siteId ? Number(siteId) : null,
        position_id: positionId ? Number(positionId) : null,
        status: 'ACTIVE'
      }])
      .select('id, first_name, last_name, email, contact_number, role_id, department_id, auth_id, site_id, position_id')
      .maybeSingle()

    if (!insertErr && createdProfile) {
      profileData = createdProfile
    } else if (insertErr) {
      profileError = insertErr
    }
  }

  if (profileError) {
    // Roll back orphaned Supabase Auth account if public.users persistence failed
    await supabase.auth.admin.deleteUser(authData.user.id).catch(() => {})
    const normalized = describeProfileError(profileError)
    return {
      authUser: null,
      profile: null,
      error: normalized.error || profileError.message,
      status: normalized.status || 400,
    }
  }

  if (!profileData) {
    await supabase.auth.admin.deleteUser(authData.user.id).catch(() => {})
    return {
      authUser: null,
      profile: null,
      error: 'The account was created, but the user details were not saved. Please check the users table setup.',
      status: 500,
    }
  }

  return {
    authUser: authData?.user || null,
    profile: decryptFields(profileData, USER_ENCRYPTED_FIELDS),
    error: null,
    status: 200,
  }
}

/**
 * Fetches a single user profile by their unique ID.
 */
export async function fetchUserById(id) {
  const { data, error } = await supabase
    .from('users')
    .select('id, first_name, last_name, user_name, email, auth_id, position_id')
    .eq('id', id)
    .maybeSingle()

  return { data, error: error?.message || null }
}

/**
 * Detaches nullable foreign-key references to a user before deletion so neither
 * Supabase Auth deletion nor public.users deletion is blocked by NO ACTION FKs.
 */
async function detachUserReferences(userId, authId) {
  const ops = [
    supabase.from('car_reports').update({ prepared_by_audited_by: null }).eq('prepared_by_audited_by', userId),
    supabase.from('car_reports').update({ acknowledged_by: null }).eq('acknowledged_by', userId),
    supabase.from('qddr_reports').update({ reported_by: null }).eq('reported_by', userId),
    supabase.from('qddr_reports').update({ approved_by: null }).eq('approved_by', userId),
    supabase.from('qddr_reports').update({ noted_by: null }).eq('noted_by', userId),
    supabase.from('qddr_reports').update({ leader: null }).eq('leader', userId),
    supabase.from('audit_logs').update({ user_id: null }).eq('user_id', userId),
    supabase.from('notifications').delete().eq('user_id', userId),
  ]

  if (authId) {
    ops.push(
      supabase.from('car_reports').update({ verified_by: null }).eq('verified_by', authId),
      supabase.from('audit_checklist_templates').update({ created_by: null }).eq('created_by', authId),
    )
  }

  const results = await Promise.allSettled(ops)
  for (const res of results) {
    if (res.status === 'fulfilled' && res.value?.error) {
      const code = res.value.error.code
      if (code !== '42P01' && code !== '42703') {
        console.warn('detachUserReferences warning:', res.value.error.message)
      }
    }
  }
}

/**
 * Deletes a user from both the public profile table and Supabase Auth, and records an audit log.
 */
export async function deleteUserById(id, actorAuthId) {
  const { data: existing, error: fetchError } = await fetchUserById(id)

  if (fetchError) return { success: false, error: fetchError, status: 500 }
  if (!existing) return { success: false, error: 'User not found.', status: 404 }

  if (existing.auth_id && !hasServiceRole) {
    return {
      success: false,
      error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY. User deletion is disabled until that key is configured.',
      status: 503,
    }
  }

  // Clear nullable FK references in reports, templates, audit logs, and notifications
  await detachUserReferences(id, existing.auth_id)

  if (existing.auth_id) {
    // Temporarily unlink auth_id on public.users in case a live FK to auth.users(id) lacks ON DELETE CASCADE
    const { error: unlinkErr } = await supabase
      .from('users')
      .update({ auth_id: null })
      .eq('id', id)
    const unlinkedAuthId = !unlinkErr

    const { error: authError } = await supabase.auth.admin.deleteUser(existing.auth_id)
    const isAlreadyGone = Boolean(
      authError && (
        authError.status === 404 ||
        String(authError.code || '').toLowerCase() === 'user_not_found' ||
        /user not found/i.test(String(authError.message || ''))
      )
    )

    if (authError && !isAlreadyGone) {
      if (unlinkedAuthId) {
        await supabase.from('users').update({ auth_id: existing.auth_id }).eq('id', id)
      }
      return { success: false, error: authError.message, status: 500 }
    }

    invalidateRbacCache(existing.auth_id)
  }

  const { error: dbError } = await supabase.from('users').delete().eq('id', id)
  if (dbError) return { success: false, error: dbError.message, status: 500 }

  const displayName =
    `${existing.first_name || ''} ${existing.last_name || ''}`.trim() ||
    existing.user_name ||
    existing.email

  try {
    await writeAudit({
      source: 'users',
      action: 'user_delete',
      userAuthId: actorAuthId,
      details: { id: existing.id ?? id, deleted_auth_id: existing.auth_id, deleted_display: displayName },
    })
  } catch (logErr) {
    console.warn('Failed to record user_delete log:', logErr?.message || logErr)
  }

  return { success: true, error: null, status: 200 }
}

/**
 * Updates a user's profile and conditionally updates their Supabase Auth credentials.
 */
export async function updateUserById(id, { firstName, lastName, email, userName, contactNumber, roleId, departmentId, siteId, positionId, password, status }, actorAuthId) {
  const { data: existing, error: fetchError } = await supabase
    .from('users')
    .select('id, first_name, last_name, user_name, email, contact_number, role_id, department_id, auth_id, status, site_id, position_id')
    .eq('id', id)
    .maybeSingle()

  if (fetchError) return { profile: null, error: fetchError.message, status: 500 }
  if (!existing) return { profile: null, error: 'User not found.', status: 404 }

  const existingContactPlain = decryptValue(existing.contact_number) || ''
  const updates = {}
  if (firstName !== undefined && firstName !== (existing.first_name || '')) updates.first_name = firstName
  if (lastName !== undefined && lastName !== (existing.last_name || '')) updates.last_name = lastName
  if (userName !== undefined && userName !== (existing.user_name || '')) updates.user_name = userName
  if (contactNumber !== undefined && contactNumber !== existingContactPlain) {
    updates.contact_number = contactNumber ? encryptValue(contactNumber) : null
  }
  if (roleId !== undefined && String(roleId) !== String(existing.role_id)) updates.role_id = roleId || null
  if (departmentId !== undefined && String(departmentId) !== String(existing.department_id)) updates.department_id = departmentId || null
  if (siteId !== undefined && String(siteId) !== String(existing.site_id ?? '')) updates.site_id = siteId || null
  if (positionId !== undefined && String(positionId) !== String(existing.position_id ?? '')) updates.position_id = positionId || null
  if (email !== undefined && email !== (existing.email || '')) updates.email = email
  if (status !== undefined && status !== (existing.status || '')) {
    const VALID_STATUSES = ['ACTIVE', 'INACTIVE', 'DEACTIVATED', 'Active', 'Inactive', 'Deactivated']
    if (VALID_STATUSES.includes(status)) {
      updates.status = status.toUpperCase()
    }
  }

  let updatedProfile = existing
  let authUpdated = false
  const prevAuthState = {}

  if (hasServiceRole && existing.auth_id && (password || (email && email !== existing.email) || updates.status)) {
    const adminUpdate = {}
    if (password) adminUpdate.password = password
    if (email && email !== existing.email) {
      adminUpdate.email = email
      prevAuthState.email = existing.email
    }
    if (updates.status) {
      adminUpdate.ban_duration = updates.status === 'ACTIVE' ? 'none' : '876000h'
      prevAuthState.ban_duration = String(existing.status || 'ACTIVE').toUpperCase() === 'ACTIVE' ? 'none' : '876000h'
    }

    const { error: authErr } = await supabase.auth.admin.updateUserById(existing.auth_id, adminUpdate)
    if (authErr) return { profile: null, error: authErr.message, status: 500 }
    authUpdated = true
  }

  if (Object.keys(updates).length > 0) {
    const { data: profileData, error: profileError } = await supabase
      .from('users')
      .update(updates)
      .eq('id', id)
      .select('id, first_name, last_name, user_name, email, contact_number, role_id, department_id, auth_id, status, site_id, position_id')
      .maybeSingle()

    if (profileError) {
      // Best-effort rollback of reversible Auth changes if DB update fails
      if (authUpdated && Object.keys(prevAuthState).length > 0) {
        try {
          await supabase.auth.admin.updateUserById(existing.auth_id, prevAuthState)
        } catch (rollbackErr) {
          console.warn('Failed to roll back Supabase Auth update after DB failure:', rollbackErr?.message || rollbackErr)
        }
      }
      return { profile: null, error: profileError.message, status: 500 }
    }
    updatedProfile = profileData || updatedProfile
    invalidateRbacCache(existing.auth_id)
  } else if (authUpdated) {
    invalidateRbacCache(existing.auth_id)
  }

  const auditUpdates = { ...updates }
  if (Object.prototype.hasOwnProperty.call(auditUpdates, 'contact_number')) {
    auditUpdates.contact_number = '[REDACTED]'
  }

  try {
    await writeAudit({
      source: 'users',
      action: 'user_update',
      userAuthId: actorAuthId,
      details: { id, updates: auditUpdates },
    })
  } catch (logErr) {
    console.warn('Failed to record user_update log:', logErr?.message || logErr)
  }

  return { profile: decryptFields(updatedProfile, USER_ENCRYPTED_FIELDS), error: null, status: 200 }
}

/**
 * Fetches the authenticated user's own profile (with contact_number decrypted).
 */
export async function fetchMyProfile(authId) {
  if (!authId) return { data: null, error: 'Missing authentication.', status: 401 }

  const { data, error } = await supabase
    .from('users')
    .select(`
      id,
      first_name,
      last_name,
      user_name,
      email,
      contact_number,
      status,
      role_id,
      department_id,
      position_id,
      site_id,
      departments ( id, department_name ),
      positions ( id, position_name ),
      roles ( id, role_name ),
      sites ( id, site_name, site_code )
    `)
    .eq('auth_id', authId)
    .maybeSingle()

  if (error) return { data: null, error: error.message, status: 500 }
  if (!data) return { data: null, error: null, status: 200 }

  return {
    data: decryptFields(data, USER_ENCRYPTED_FIELDS),
    error: null,
    status: 200,
  }
}

/**
 * Updates the authenticated user's own safe profile fields (encrypting contact_number).
 */
export async function updateMyProfile(authId, { first_name, last_name, user_name, contact_number }) {
  if (!authId) return { data: null, error: 'Missing authentication.', status: 401 }

  const updates = {}
  if (first_name !== undefined) updates.first_name = String(first_name).trim()
  if (last_name !== undefined) updates.last_name = String(last_name).trim()
  if (user_name !== undefined) updates.user_name = String(user_name).trim()
  if (contact_number !== undefined) {
    const trimmed = String(contact_number || '').trim()
    updates.contact_number = trimmed ? encryptValue(trimmed) : null
  }

  if (Object.keys(updates).length === 0) {
    return fetchMyProfile(authId)
  }

  const { data, error } = await supabase
    .from('users')
    .update(updates)
    .eq('auth_id', authId)
    .select('id, first_name, last_name, user_name, email, contact_number, role_id, department_id, position_id, site_id, status')
    .maybeSingle()

  if (error) return { data: null, error: error.message, status: 500 }

  invalidateRbacCache(authId)

  return {
    data: decryptFields(data, USER_ENCRYPTED_FIELDS),
    error: null,
    status: 200,
  }
}


/**
 * Updates the status of a specific user.
 */
export async function updateUserStatusById(id, status, actorAuthId, actorDbUser = null) {
  const VALID_STATUSES = ['Active', 'Inactive', 'Deactivated', 'ACTIVE', 'INACTIVE', 'DEACTIVATED']

  if (!VALID_STATUSES.includes(status)) {
    return { success: false, error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}.`, status: 400 }
  }

  const normalisedStatus = status.toUpperCase()
  const { data: existing, error: fetchError } = await supabase
    .from('users')
    .select('id, auth_id, status')
    .eq('id', id)
    .maybeSingle()

  if (fetchError) return { success: false, error: fetchError.message, status: 500 }
  if (!existing) return { success: false, error: 'User not found.', status: 404 }

  const actorIsAdminOrUserMgr = Boolean(
    actorDbUser &&
    (
      isAdminRole(actorDbUser.role_name) ||
      (Array.isArray(actorDbUser.permissions?.rights) && actorDbUser.permissions.rights.includes('manage_users'))
    )
  )

  if (actorDbUser && !actorIsAdminOrUserMgr) {
    return {
      success: false,
      error: 'Only an Administrator can modify user status.',
      status: 403,
    }
  }

  const prevBanDuration = String(existing.status || 'ACTIVE').toUpperCase() === 'ACTIVE' ? 'none' : '876000h'

  if (hasServiceRole && existing.auth_id) {
    const { error: authErr } = await supabase.auth.admin.updateUserById(existing.auth_id, {
      ban_duration: normalisedStatus === 'ACTIVE' ? 'none' : '876000h'
    })
    if (authErr) {
      return { success: false, error: `Failed to update authentication status: ${authErr.message}`, status: 500 }
    }
  }

  const { error: dbError } = await supabase
    .from('users')
    .update({ status: normalisedStatus })
    .eq('id', id)

  if (dbError) {
    if (hasServiceRole && existing.auth_id) {
      try {
        await supabase.auth.admin.updateUserById(existing.auth_id, { ban_duration: prevBanDuration })
      } catch (rollbackErr) {
        console.warn('Failed to roll back Supabase Auth ban_duration:', rollbackErr?.message || rollbackErr)
      }
    }
    return { success: false, error: dbError.message, status: 500 }
  }

  invalidateRbacCache(existing.auth_id)

  try {
    await writeAudit({
      source: 'users',
      action: 'user_status_update',
      userAuthId: actorAuthId,
      details: { id, status: normalisedStatus },
    })
  } catch (logErr) {
    console.warn('Failed to record user_status_update log:', logErr?.message || logErr)
  }

  return { success: true, error: null, status: 200 }
}

export async function createUsersBulk({ users, actorRoleName, actorAuthId, actorSiteId = null }) {
  if (!Array.isArray(users) || users.length === 0) {
    return { succeeded: [], failed: [], total: 0, error: 'No users provided for bulk import.' }
  }

  if (!hasServiceRole) {
    return {
      succeeded: [],
      failed: [],
      total: users.length,
      error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY. User creation is disabled until that key is configured.'
    }
  }

  const [rolesRes, posRes] = await Promise.all([
    supabase.from('roles').select('id, role_name'),
    supabase.from('positions').select('id, role_id')
  ])
  const roleMap = new Map((rolesRes.data || []).map((r) => [r.id, r.role_name]))
  const posRoleMap = new Map((posRes.data || []).map((p) => [p.id, p.role_id]))

  const isActorAdmin = isAdminRole(actorRoleName)

  const succeeded = []
  const failed = []

  for (let i = 0; i < users.length; i++) {
    const row = users[i]
    const rowNum = i + 1
    const {
      firstName,
      lastName,
      userName,
      email,
      contactNumber,
      roleId,
      departmentId,
      siteId,
      positionId
    } = row || {}

    let password = row?.password ? String(row.password).trim() : ''
    // Generate cryptographically secure temporary password if omitted
    if (!password) {
      const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$'
      let generated = ''
      for (let c = 0; c < 12; c++) {
        generated += chars.charAt(crypto.randomInt(0, chars.length))
      }
      password = generated
    }

    const cleanFirst = String(firstName || '').trim()
    const cleanLast = String(lastName || '').trim()
    const cleanUser = String(userName || '').trim()
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanContact = contactNumber ? String(contactNumber).trim() : null

    // Validation
    if (!cleanFirst || !cleanLast || !cleanEmail || !cleanUser || !departmentId) {
      failed.push({
        row: rowNum,
        email: cleanEmail || '(empty)',
        userName: cleanUser || '(empty)',
        error: 'First name, last name, username, email, and department are required.'
      })
      continue
    }

    const invalidNameRegex = /[^a-zA-Z\s\-']/
    if (invalidNameRegex.test(cleanFirst) || invalidNameRegex.test(cleanLast)) {
      failed.push({
        row: rowNum,
        email: cleanEmail,
        userName: cleanUser,
        error: 'First and Last names cannot contain numbers or special characters.'
      })
      continue
    }

    if (!/@gmail\.com$/i.test(cleanEmail)) {
      failed.push({
        row: rowNum,
        email: cleanEmail,
        userName: cleanUser,
        error: 'Only Gmail addresses are allowed.'
      })
      continue
    }

    if (cleanContact && !/^\d{11}$/.test(cleanContact)) {
      failed.push({
        row: rowNum,
        email: cleanEmail,
        userName: cleanUser,
        error: 'Contact number must be exactly 11 digits.'
      })
      continue
    }

    if (password.length < 6) {
      failed.push({
        row: rowNum,
        email: cleanEmail,
        userName: cleanUser,
        error: 'Password must be at least 6 characters.'
      })
      continue
    }

    // Role check: non-admins cannot assign Admin roles
    if (!isActorAdmin) {
      let resolvedRoleId = roleId
      if (!resolvedRoleId && positionId) {
        resolvedRoleId = posRoleMap.get(Number(positionId))
      }
      const targetRoleName = roleMap.get(Number(resolvedRoleId))
      if (isAdminRole(targetRoleName)) {
        failed.push({
          row: rowNum,
          email: cleanEmail,
          userName: cleanUser,
          error: 'Only Administrators can assign Administrator roles or positions.'
        })
        continue
      }
    }

    // Site isolation check: non-admins can only import users into their own assigned site
    let effectiveSiteId = siteId ? Number(siteId) : null
    if (!isActorAdmin) {
      if (actorSiteId !== null && actorSiteId !== undefined) {
        if (effectiveSiteId !== null && String(effectiveSiteId) !== String(actorSiteId)) {
          failed.push({
            row: rowNum,
            email: cleanEmail,
            userName: cleanUser,
            error: 'You can only import users into your assigned site.'
          })
          continue
        }
        effectiveSiteId = Number(actorSiteId)
      } else if (effectiveSiteId !== null) {
        failed.push({
          row: rowNum,
          email: cleanEmail,
          userName: cleanUser,
          error: 'You do not have permission to assign users to a different site.'
        })
        continue
      }
    }

    // Create user in Auth + DB
    const { profile, error: createError } = await createUserWithAuth({
      firstName: cleanFirst,
      lastName: cleanLast,
      email: cleanEmail,
      password,
      userName: cleanUser,
      contactNumber: cleanContact,
      roleId: roleId ? Number(roleId) : null,
      departmentId: departmentId ? Number(departmentId) : null,
      siteId: effectiveSiteId,
      positionId: positionId ? Number(positionId) : null,
    })

    if (createError || !profile) {
      failed.push({
        row: rowNum,
        email: cleanEmail,
        userName: cleanUser,
        error: createError || 'Failed to create user account.'
      })
      continue
    }

    // Dispatch welcome email
    sendNewUserCredentialsEmail({
      toEmail: cleanEmail,
      password,
      frontendUrl: getPrimaryFrontendUrl(),
      displayName: `${cleanFirst} ${cleanLast}`.trim(),
    }).catch((err) => {
      console.warn('Failed to send welcome email during bulk import:', err?.message || err)
    })

    try {
      await writeAudit({
        level: 'audit',
        source: 'users',
        action: 'user_create',
        userAuthId: actorAuthId,
        details: {
          id: profile.id,
          email: profile.email,
          role_id: profile.role_id,
          department_id: profile.department_id,
          bulk_import: true
        }
      })
    } catch (auditErr) {
      console.warn('Failed to write audit log in bulk create:', auditErr?.message || auditErr)
    }

    succeeded.push({
      id: profile.id,
      email: profile.email,
      userName: profile.user_name,
      firstName: profile.first_name,
      lastName: profile.last_name,
      temporaryPassword: password
    })
  }

  if (succeeded.length > 0) {
    try {
      await writeAudit({
        level: 'audit',
        source: 'users',
        action: 'users_bulk_import',
        userAuthId: actorAuthId,
        details: {
          total: users.length,
          succeededCount: succeeded.length,
          failedCount: failed.length
        }
      })
    } catch (auditErr) {
      console.warn('Failed to record users_bulk_import audit:', auditErr?.message || auditErr)
    }
  }

  return {
    succeeded,
    failed,
    total: users.length,
    error: null
  }
}
