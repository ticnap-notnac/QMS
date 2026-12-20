import SettingsNavbar from '@/components/Navbars/SettingsNavbar'
import AdminNavbar from '@/components/Navbars/AdminNavbar'
import AddCategoryModal from '@/components/Modals/AddCategoryModal'
import AdminListPanel from '@/components/Panels/AdminListPanel'
import SearchForm from '@/components/Forms/SearchForm'
import ConfirmDialog from '@/components/Modals/ConfirmDialog'
import { usePositionsLogic } from '@/hooks/admin/useAdminPanel.js'
import { hasAdminPanelAccess } from '@/utils/roleUtils.js'
import Toast from '@/components/UI/Toast.jsx'
import './AdminPanel.css'

export default function PositionsPage({ userRole, userPermissions }) {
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
  } = usePositionsLogic()

  const canAccess = hasAdminPanelAccess(userRole, userPermissions, ['manage_roles', 'manage_categories', 'manage_users'])

  return (
    <div className="page-root">
      {canAccess ? (
        <main className="page-main-wide">
          <h1 className="page-title">Manage Positions</h1>
          <SettingsNavbar userRole={userRole} />

          <div className="glass-card-rounded-bottom">
            <div className="admin-inner-panel">
              <div className="search-row">
                <div className="admin-top-row">
                  <div className="admin-tabs-wrap">
                    <AdminNavbar activeTab="Position" />
                  </div>
                </div>

                <div className="admin-search-actions-row">
                  <div className="admin-search-container">
                    <SearchForm value={searchQuery} onChange={setSearchQuery} onSubmit={reload} placeholder="Search positions..." />
                  </div>
                  <div className="admin-actions-right">
                    <button onClick={openCategoryModal} className="btn-add-action">+ Add Position</button>
                  </div>
                </div>
              </div>

              <div className="glass-card-content">
                <div className="panel-narrow">
                  <p className="glass-card-subtext">Please click the "+ Add Position" button to add a new Position.</p>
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
