import SettingsNavbar from '@/components/Navbars/SettingsNavbar'
import AdminNavbar from '@/components/Navbars/AdminNavbar'
import ProductTypeModal from '@/components/Modals/ProductTypeModal'
import AdminListPanel from '@/components/Panels/AdminListPanel'
import SearchForm from '@/components/Forms/SearchForm'
import ConfirmDialog from '@/components/Modals/ConfirmDialog'
import { useProductTypesLogic } from '@/hooks/admin/useAdminPanel.js'
import { hasAdminPanelAccess } from '@/utils/roleUtils.js'
import Toast from '@/components/UI/Toast.jsx'
import './AdminPanel.css'

export default function ProductTypesPage({ userRole, userPermissions }) {
  const {
    items,
    searchQuery,
    setSearchQuery,
    reload,
    isCategoryModalOpen,
    openCategoryModal,
    closeCategoryModal,
    categoryInput,
    setCategoryInput,
    availableProducts,
    selectedProductIds,
    toggleProductSelection,
    formError,
    formMessage,
    creating,
    editingItem,
    handleSubmitCategory,
    error,
    clearError,
    toast,
    setToast,
    listPanelProps,
    confirmDialogProps
  } = useProductTypesLogic()

  const canAccess = hasAdminPanelAccess(userRole, userPermissions, ['manage_categories', 'manage_users'])

  return (
    <div className="page-root">
      {canAccess ? (
        <main className="page-main-wide">
          <h1 className="page-title">Manage Product Types</h1>
          <SettingsNavbar userRole={userRole} />

          <div className="glass-card-rounded-bottom">
            <div className="admin-inner-panel">
              <div className="search-row">
                <div className="admin-top-row">
                  <div className="admin-tabs-wrap">
                    <AdminNavbar activeTab="Product Types" />
                  </div>
                </div>

                <div className="admin-search-actions-row">
                  <div className="admin-search-container">
                    <SearchForm value={searchQuery} onChange={setSearchQuery} onSubmit={reload} placeholder="Search product types..." />
                  </div>
                  <div className="admin-actions-right">
                    <button onClick={openCategoryModal} className="btn-add-action">+ Add Product Type</button>
                  </div>
                </div>
              </div>

              <div className="glass-card-content">
                <div className="panel-narrow">
                  <p className="glass-card-subtext">Please click the "+ Add Product Type" button to add a new Product Type and assign products to it.</p>
                  <AdminListPanel {...listPanelProps} />
                </div>
              </div>
            </div>
          </div>

          <ProductTypeModal
            isOpen={isCategoryModalOpen}
            onClose={closeCategoryModal}
            onSubmit={handleSubmitCategory}
            title={editingItem ? 'Edit Product Type' : 'Add Product Type'}
            productTypeName={categoryInput}
            onProductTypeNameChange={(e) => setCategoryInput(e.target.value)}
            availableProducts={availableProducts}
            productTypes={items}
            editingProductTypeId={editingItem?.id}
            selectedProductIds={selectedProductIds}
            onProductToggle={toggleProductSelection}
            loading={creating}
            error={formError}
            message={formMessage}
            submitLabel={editingItem ? 'Save Changes' : 'Add Product Type'}
            helperText="Create a product type category (e.g., Liquid Milk) and select which products belong under it."
          />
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
