import { createContext, useContext, useCallback, useEffect, useState } from 'react'
import { loadRoles as loadRolesController } from '@/services/roleService'
import { loadDepartments as loadDepartmentsController } from '@/services/departmentService'
import { fetchSites } from '@/services/siteService'
import { fetchPositions } from '@/services/positionService'
import { fetchProducts } from '@/services/productService'
import { supabase } from '@/utils/supabase'

const LookupContext = createContext({
  roles: [],
  departments: [],
  sites: [],
  positions: [],
  products: [],
  userSiteId: null,
  userSiteName: null,
  loading: false,
  error: '',
  reloadLookups: async () => {},
})

export function LookupProvider({ children }) {
  const [roles, setRoles] = useState([])
  const [departments, setDepartments] = useState([])
  const [sites, setSites] = useState([])
  const [positions, setPositions] = useState([])
  const [products, setProducts] = useState([])
  const [userSiteId, setUserSiteId] = useState(null)
  const [userSiteName, setUserSiteName] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const resolveUserSite = useCallback(async (session) => {
    if (!session?.user?.id) return
    try {
      const { data } = await supabase
        .from('users')
        .select('site_id, sites(id, site_name, site_code)')
        .eq('auth_id', session.user.id)
        .maybeSingle()
      setUserSiteId(data?.site_id ?? null)
      setUserSiteName(data?.sites?.site_name ?? null)
    } catch (err) {
      console.warn('Failed to resolve user site:', err?.message || err)
    }
  }, [])

  const reloadLookups = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      // Bypass loading database lookups if not logged in to prevent 401 console errors
      return
    }

    setLoading(true)
    setError('')
    try {
      const [r, d, s, p, prod] = await Promise.all([
        loadRolesController(),
        loadDepartmentsController(),
        fetchSites(),
        fetchPositions(),
        fetchProducts().catch(() => []),
        resolveUserSite(session),
      ])
      // If a reload unexpectedly returns empty arrays but we already have values,
      // preserve the existing lookups to avoid wiping the UI due to a transient API glitch.
      setRoles((prev) => {
        const next = r || []
        if (next.length === 0 && Array.isArray(prev) && prev.length > 0) {
          console.warn('Lookup reload returned no roles; preserving existing roles')
          return prev
        }
        return next
      })
      setDepartments((prev) => {
        const next = d || []
        if (next.length === 0 && Array.isArray(prev) && prev.length > 0) {
          console.warn('Lookup reload returned no departments; preserving existing departments')
          return prev
        }
        return next
      })
      setSites(Array.isArray(s) ? s : [])
      setPositions(Array.isArray(p) ? p : [])
      setProducts(Array.isArray(prod) ? prod : [])
    } catch (err) {
      console.error('Lookup reload error:', err)
      setRoles([])
      setDepartments([])
      setSites([])
      setPositions([])
      setProducts([])
      setError('We could not load reference data (departments, roles, etc.). Please refresh the page.')
    } finally {
      setLoading(false)
    }
  }, [resolveUserSite])

  useEffect(() => {
    // Initial load check
    reloadLookups()

    // Listen for auth state changes (skip INITIAL_SESSION/TOKEN_REFRESHED to avoid duplicate fetches)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        reloadLookups()
      } else if (event === 'SIGNED_OUT' || !session) {
        setRoles([])
        setDepartments([])
        setSites([])
        setPositions([])
        setProducts([])
        setUserSiteId(null)
        setUserSiteName(null)
        setError('')
      }
    })

    return () => {
      subscription?.unsubscribe()
    }
  }, [reloadLookups])

  return (
    <LookupContext.Provider value={{ roles, departments, sites, positions, products, userSiteId, userSiteName, loading, error, reloadLookups }}>
      {children}
    </LookupContext.Provider>
  )
}

export function useLookup() {
  return useContext(LookupContext)
}

export default LookupContext
