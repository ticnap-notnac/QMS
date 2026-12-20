import SettingsNavbar from '@/components/Navbars/SettingsNavbar'
import AdminNavbar from '@/components/Navbars/AdminNavbar'
import AddCategoryModal from '@/components/Modals/AddCategoryModal'
import AdminListPanel from '@/components/Panels/AdminListPanel'
import SearchForm from '@/components/Forms/SearchForm'
import ConfirmDialog from '@/components/Modals/ConfirmDialog'
import { useSeverityCategoryLogic } from '@/hooks/admin/useAdminPanel.js'
import { hasAdminPanelAccess } from '@/utils/roleUtils.js'
import Toast from '@/components/UI/Toast.jsx'
import './AdminPanel.css'

export default function SeverityCategoryPage({ userRole, userPermissions }) {
  const {
    searchQuery,
    setSearchQuery,
    reload,
    openCategoryModal,
    error,
    clearError,
    toast,
    setToast,
    listPanelProps,
    categoryModalProps,
    confirmDialogProps
  } = useSeverityCategoryLogic()

  const canAccess = hasAdminPanelAccess(userRole, userPermissions, ['manage_categories', 'manage_users'])

  return (
    <div className="page-root">
      {canAccess ? (
        <main className="page-main-wide">
          <h1 className="page-title">Manage Non-Conformance Types</h1>
          <SettingsNavbar userRole={userRole} />

          <div className="glass-card-rounded-bottom">
            <div className="admin-inner-panel">
              <div className="search-row">
                <div className="admin-top-row">
                  <div className="admin-tabs-wrap">
                    <AdminNavbar activeTab="Non-Conformance Types" />
                  </div>
                </div>

                <div className="admin-search-actions-row">
                  <div className="admin-search-container">
                    <SearchForm value={searchQuery} onChange={setSearchQuery} onSubmit={reload} placeholder="Search non-conformance types..." />
                  </div>
                  <div className="admin-actions-right">
                    <button onClick={openCategoryModal} className="btn-add-action">+ Add Type</button>
                  </div>
                </div>
              </div>

              <div className="glass-card-content">
                <div className="panel-narrow">
                  <p className="glass-card-subtext">Please click the "+ Add Type" button to add a new Non-Conformance Type.</p>
                  <AdminListPanel {...listPanelProps} />
                </div>
              </div>
            </div>
          </div>

          <AddCategoryModal {...categoryModalProps} />
          <ConfirmDialog {...confirmDialogProps} />
          {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
          {error && !toast && <Toast message={error} type="error" onClose={clearError} />}
        </main>
      ) : (
        <main className="page-main-centered">
          <h1 className="page-title">Access Denied</h1>
          <div className="access-denied-text">You don't have permission to access this page.</div>
        </main>
      )}
    </div>
  )
}
