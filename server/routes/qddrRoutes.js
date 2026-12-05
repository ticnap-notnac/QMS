import { Router } from 'express'
import { createQddr, listQddrs, updateQddr, editQddr, deleteQddr, restoreQddr, permanentDeleteQddr, getQddrRecurringTrends, rateQddr } from '../controllers/qddrController.js'
import { requirePermission } from '../middlewares/roleMiddleware.js'
import { validateRequest } from '../middlewares/validateRequest.js'
import { createQddrSchema, updateQddrSchema } from '../validations/qddrValidation.js'

const router = Router()

router.get('/qddr', requirePermission(['view_qddr_reports', 'reports', 'dcc', 'dashboard', 'admin_panel']), listQddrs)
router.post('/qddr', requirePermission(['create_qddr_report', 'create_report']), validateRequest(createQddrSchema), createQddr)
router.get('/qddr/recurring-trends', requirePermission(['view_qddr_reports', 'reports', 'dcc', 'dashboard']), getQddrRecurringTrends)
router.put('/qddr/:id', requirePermission(['accept_decline_report', 'create_qddr_report', 'create_report', 'edit_delete_report']), validateRequest(updateQddrSchema), updateQddr)
router.post('/qddr/:id/rate', requirePermission(['view_qddr_reports', 'reports', 'dcc']), rateQddr)
router.post('/qddr/:id/restore', requirePermission('edit_delete_report'), restoreQddr)
router.delete('/qddr/:id/permanent', requirePermission('edit_delete_report'), permanentDeleteQddr)

// Note: editQddr is a separate route for full form edits, using different roles/validation potentially, but we'll re-use the generic id path
router.put('/qddr/:id/edit', requirePermission('edit_delete_report'), editQddr)
router.delete('/qddr/:id', requirePermission('edit_delete_report'), deleteQddr)

export default router
