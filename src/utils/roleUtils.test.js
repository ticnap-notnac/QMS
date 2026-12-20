import { describe, it, expect } from 'vitest'
import { hasAdminPanelAccess } from './roleUtils.js'

describe('hasAdminPanelAccess RBAC enforcement', () => {
  it('always grants access to Administrator roles', () => {
    expect(hasAdminPanelAccess('Admin', { pages: [], rights: [] }, ['manage_users'])).toBe(true)
    expect(hasAdminPanelAccess('System Administrator', null, ['manage_roles'])).toBe(true)
  })

  it('requires matching allowedRights when specified even if admin_panel page is present', () => {
    const categoryOnlyPerms = {
      pages: ['dashboard', 'admin_panel'],
      rights: ['manage_categories'],
    }
    expect(hasAdminPanelAccess('QA Officer', categoryOnlyPerms, ['manage_users'])).toBe(false)
    expect(hasAdminPanelAccess('QA Officer', categoryOnlyPerms, ['manage_roles'])).toBe(false)
    expect(hasAdminPanelAccess('QA Officer', categoryOnlyPerms, ['manage_categories'])).toBe(true)
  })

  it('checks admin_panel page when no specific allowedRights are required', () => {
    expect(hasAdminPanelAccess('QA Officer', { pages: ['admin_panel'], rights: [] }, [])).toBe(true)
    expect(hasAdminPanelAccess('QA Officer', { pages: ['dashboard'], rights: [] }, [])).toBe(false)
  })
})
