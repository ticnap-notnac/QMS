import { Router } from 'express'
import { createCar, listCars, submitCapa, verifyCar, getCarsForClause, getCarById, editCar, deleteCar, restoreCar, permanentDeleteCar, getCarRecurringTrends, rateCar } from '../../controllers/reports/carController.js'
import { suggestClauses } from '../../controllers/ai/clauseMatchController.js'
import { requirePermission } from '../../middlewares/roleMiddleware.js'
import { validateRequest } from '../../middlewares/validateRequest.js'
import { createCarSchema, submitCapaSchema, verifyCarSchema } from '../../validations/carValidation.js'

const router = Router()

router.get('/car', requirePermission(['view_car_reports', 'reports', 'dcc', 'dashboard', 'iso']), listCars)
router.post('/car', requirePermission(['create_car_report', 'create_report']), validateRequest(createCarSchema), createCar)
router.get('/car/recurring-trends', requirePermission(['view_car_reports', 'reports', 'dcc', 'dashboard']), getCarRecurringTrends)
router.get('/car/:id', requirePermission(['view_car_reports', 'reports', 'dcc', 'iso']), getCarById)
router.post('/car/suggest-clauses', requirePermission(['create_car_report', 'create_report', 'reports']), suggestClauses)
router.put('/car/:id/capa', requirePermission('submit_capa'), validateRequest(submitCapaSchema), submitCapa)
router.put('/car/:id/verify', requirePermission('verify_car'), validateRequest(verifyCarSchema), verifyCar)
router.post('/car/:id/rate', requirePermission('rate_reports'), rateCar)
router.post('/car/:id/restore', requirePermission('edit_delete_report'), restoreCar)
router.delete('/car/:id/permanent', requirePermission('edit_delete_report'), permanentDeleteCar)
router.get('/car/clause/:clauseId/cars', requirePermission(['view_car_reports', 'reports', 'dcc', 'iso']), getCarsForClause)

router.put('/car/:id', requirePermission('edit_delete_report'), editCar)
router.delete('/car/:id', requirePermission('edit_delete_report'), deleteCar)

export default router
