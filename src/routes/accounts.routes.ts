import { Router } from 'express'
import { asyncHandler } from '../middleware/asyncHandler.js'
import {
  getAccounts, getAccountById, getSummary, createAccount,
  deposit, withdraw, transfer,
  deactivateAccount, reactivateAccount, getTransactions
} from '../controllers/accounts.controller.js'

const router = Router()

// Specific routes BEFORE parameterized ones
router.get('/summary', asyncHandler(getSummary))
router.post('/transfer', asyncHandler(transfer))

router.get('/', asyncHandler(getAccounts))
router.post('/', asyncHandler(createAccount))
router.get('/:id', asyncHandler(getAccountById))
router.get('/:id/transactions', asyncHandler(getTransactions))
router.patch('/:id/deposit', asyncHandler(deposit))
router.patch('/:id/withdraw', asyncHandler(withdraw))
router.patch('/:id/deactivate', asyncHandler(deactivateAccount))
router.patch('/:id/reactivate', asyncHandler(reactivateAccount))

export default router