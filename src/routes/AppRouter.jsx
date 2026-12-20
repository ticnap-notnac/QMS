import { Routes, Route, Navigate } from 'react-router-dom'
import { Suspense, lazy } from 'react'
import { LoaderCircle } from 'lucide-react'
import { isAdminRole } from '@/utils/roleUtils.js'

// Lazy load pages to enable code-splitting
const DashboardPage = lazy(() => import('@/pages/DashboardPage.jsx'))
const ReportsPage = lazy(() => import('@/pages/ReportsPage.jsx'))
const ISOPage = lazy(() => import('@/pages/ISOPage.jsx'))
const DCCPage = lazy(() => import('@/pages/DCCPage.jsx'))
const UserInformationPage = lazy(() => import('@/pages/UserInformationPage.jsx'))
const AddUserPage = lazy(() => import('@/pages/AddUserPage.jsx'))
const RolesPage = lazy(() => import('@/pages/RolesPage.jsx'))
const DepartmentsPage = lazy(() => import('@/pages/DepartmentsPage.jsx'))
const LocationsPage = lazy(() => import('@/pages/LocationsPage.jsx'))
const ProductsPage = lazy(() => import('@/pages/ProductsPage.jsx'))
const ProductTypesPage = lazy(() => import('@/pages/ProductTypesPage.jsx'))
const ISOStandardsPage = lazy(() => import('@/pages/ISOStandardsPage.jsx'))
const SeverityCategoryPage = lazy(() => import('@/pages/SeverityCategoryPage.jsx'))
const PositionsPage = lazy(() => import('@/pages/PositionsPage.jsx'))
const SettingsPage = lazy(() => import('@/pages/SettingsPage.jsx'))
const AuditToolsPage = lazy(() => import('@/pages/AuditToolsPage.jsx'))
const PermissionsPage = lazy(() => import('@/pages/PermissionsPage.jsx'))
const IntegrationsPage = lazy(() => import('@/pages/IntegrationsPage.jsx'))

const PageLoader = () => (
  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', width: '100%', minHeight: '400px' }}>
    <LoaderCircle size={32} className="iso-spinner" color="#1A435A" />
  </div>
)

const AccessDenied = () => (
  <div className="page-root">
    <main className="page-main-centered">
      <h1 className="page-title">Access Denied</h1>
      <div className="access-denied-text">You don't have permission to access this page. Please contact your administrator if you need access.</div>
    </main>
  </div>
)

const ProtectedRoute = ({ pageKey, rightKey, sharedProps, children }) => {
  if (isAdminRole(sharedProps?.userRole)) return children

  const hasExplicitPages = Array.isArray(sharedProps?.userPermissions?.pages)
  const pagesList = hasExplicitPages ? sharedProps.userPermissions.pages : []
  const rightsList = Array.isArray(sharedProps?.userPermissions?.rights)
    ? sharedProps.userPermissions.rights
    : []

  if (rightKey) {
    return rightsList.includes(rightKey) ? children : <AccessDenied />
  }

  if (pageKey && !pagesList.includes(pageKey)) {
    return <AccessDenied />
  }

  return children
}

export default function AppRouter({ sharedProps, refreshUserData }) {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/" element={<ProtectedRoute pageKey="dashboard" sharedProps={sharedProps}><DashboardPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/dashboard" element={<ProtectedRoute pageKey="dashboard" sharedProps={sharedProps}><DashboardPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute pageKey="reports" sharedProps={sharedProps}><ReportsPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/iso" element={<ProtectedRoute pageKey="iso" sharedProps={sharedProps}><ISOPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/dcc" element={<ProtectedRoute pageKey="dcc" sharedProps={sharedProps}><DCCPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute pageKey="settings" sharedProps={sharedProps}><SettingsPage {...sharedProps} onProfileUpdate={refreshUserData} /></ProtectedRoute>} />
        <Route path="/settings/profile" element={<ProtectedRoute pageKey="settings" sharedProps={sharedProps}><UserInformationPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/roles" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_roles" sharedProps={sharedProps}><RolesPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/permissions" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_roles" sharedProps={sharedProps}><PermissionsPage {...sharedProps} onPermissionsUpdated={refreshUserData} /></ProtectedRoute>} />
        <Route path="/settings/departments" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_categories" sharedProps={sharedProps}><DepartmentsPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/locations" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_categories" sharedProps={sharedProps}><LocationsPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/products" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_categories" sharedProps={sharedProps}><ProductsPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/product-types" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_categories" sharedProps={sharedProps}><ProductTypesPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/iso-standards" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_iso" sharedProps={sharedProps}><ISOStandardsPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/severity-category" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_categories" sharedProps={sharedProps}><SeverityCategoryPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/non-conformance-types" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_categories" sharedProps={sharedProps}><SeverityCategoryPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/positions" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_categories" sharedProps={sharedProps}><PositionsPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/settings/integrations" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_categories" sharedProps={sharedProps}><IntegrationsPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute pageKey="admin_panel" rightKey="manage_users" sharedProps={sharedProps}><AddUserPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="/audit-tools" element={<ProtectedRoute pageKey="audit_tools" sharedProps={sharedProps}><AuditToolsPage {...sharedProps} /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  )
}
