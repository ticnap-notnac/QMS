import useAddUserLogic from './useAddUserLogic'
import useDepartmentsLogic from './useDepartmentsLogic'
import useLocationsLogic from './useLocationsLogic'
import useProductTypesLogic from './useProductTypesLogic'
import useProductsLogic from './useProductsLogic'
import useISOStandardsLogic from './useISOStandardsLogic'
import useSeverityCategoryLogic from './useSeverityCategoryLogic'
import usePositionsLogic from './usePositionsLogic'

// Unified entry point hook aggregating all admin panel hooks
export function useAdminPanel({ userRole, userName } = {}) {
  const addUser = useAddUserLogic({ currentUserRole: userRole })
  const departments = useDepartmentsLogic({ userRole })
  const locations = useLocationsLogic({ userRole })
  const productTypes = useProductTypesLogic({ userRole })
  const products = useProductsLogic({ userRole })
  const isoStandards = useISOStandardsLogic({ userRole, userName })
  const severityCategory = useSeverityCategoryLogic({ userRole })
  const positions = usePositionsLogic({ userRole })

  return {
    addUser,
    departments,
    locations,
    productTypes,
    products,
    isoStandards,
    severityCategory,
    positions
  }
}

// Re-export individual hooks for page-specific imports
export {
  useAddUserLogic,
  useDepartmentsLogic,
  useLocationsLogic,
  useProductTypesLogic,
  useProductsLogic,
  useISOStandardsLogic,
  useSeverityCategoryLogic,
  usePositionsLogic
}


