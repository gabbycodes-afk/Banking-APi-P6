
import { Router } from 'express'
import { asyncHandler } from '../middleware/asyncHandler.js'
import { requireRole } from '../middleware/auth.js'
import {
  getCustomerById,
  createCustomer,
  updateCustomerRole,
  getAllCustomers
} from '../controllers/customers.controller.js'

const router = Router()

// Admins and tellers can view all customers
router.get(
  '/',
  requireRole('admin', 'teller'),
  asyncHandler(getAllCustomers)
)

router.get('/:id', asyncHandler(getCustomerById))
router.post('/', asyncHandler(createCustomer))

// Admins only can promote customers to teller
router.patch(
  '/:id/role',
  requireRole('admin'),
  asyncHandler(updateCustomerRole)
)

export default router
