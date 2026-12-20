import { Router } from 'express'
import { createUser, createUsersBulk, deleteUser, getMyProfile, getUsers, updateOwnProfile, updateUser, updateUserStatus } from '../../controllers/admin/userController.js'
import { requirePermission, requireRoles } from '../../middlewares/roleMiddleware.js'
import { validateRequest } from '../../middlewares/validateRequest.js'
import { createUserSchema, createUsersBulkSchema, updateUserSchema, updateUserStatusSchema } from '../../validations/userValidation.js'
const router = Router()

router.get('/me', getMyProfile)
router.put('/me', updateOwnProfile)
router.get('/', getUsers)
router.post('/bulk', requirePermission(['manage_users', 'admin_panel']), validateRequest(createUsersBulkSchema), createUsersBulk)
router.post('/', requirePermission(['manage_users', 'admin_panel']), validateRequest(createUserSchema), createUser)
router.put('/:id', requirePermission(['manage_users', 'admin_panel']), validateRequest(updateUserSchema), updateUser)
router.delete('/:id', requirePermission(['manage_users', 'admin_panel']), deleteUser)
router.patch('/:id/status', requireRoles(['admin', 'super admin', 'system administrator'], ['manage_users', 'admin_panel']), validateRequest(updateUserStatusSchema), updateUserStatus)

export default router
