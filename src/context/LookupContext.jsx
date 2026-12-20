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
      const results = await Promise.allSettled([
        loadRolesController(),
        loadDepartmentsController(),
        fetchSites(),
        fetchPositions(),
        fetchProducts(),
        resolveUserSite(session),
      ])

      const [rRes, dRes, sRes, pRes, prodRes] = results
      let anyFailed = false

      if (rRes.status === 'fulfilled') {
        const next = rRes.value || []
        setRoles((prev) => {
          if (next.length === 0 && Array.isArray(prev) && prev.length > 0) {
            console.warn('Lookup reload returned no roles; preserving existing roles')
            return prev
          }
          return next
        })
      } else {
        anyFailed = true
      }

      if (dRes.status === 'fulfilled') {
        const next = dRes.value || []
        setDepartments((prev) => {
          if (next.length === 0 && Array.isArray(prev) && prev.length > 0) {
            console.warn('Lookup reload returned no departments; preserving existing departments')
            return prev
          }
          return next
        })
      } else {
        anyFailed = true
      }

      if (sRes.status === 'fulfilled' && Array.isArray(sRes.value)) {
        setSites(sRes.value)
      } else if (sRes.status === 'rejected') {
        anyFailed = true
      }

      if (pRes.status === 'fulfilled' && Array.isArray(pRes.value)) {
        setPositions(pRes.value)
      } else if (pRes.status === 'rejected') {
        anyFailed = true
      }

      if (prodRes.status === 'fulfilled' && Array.isArray(prodRes.value)) {
        setProducts(prodRes.value)
      }

      if (anyFailed) {
        setError('Some reference data could not be refreshed. Existing cached values were preserved.')
      }
    } catch (err) {
      console.error('Lookup reload error:', err)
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
