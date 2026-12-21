
import { Request, Response } from 'express'
import { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { AppError } from '../middleware/errorHandler.js'

const VALID_TYPES = ['savings', 'current', 'fixed']

// Parse and validate the :id URL parameter
const parseId = (raw: string | string[]): number => {
  const id = Number(raw)
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Account id must be a positive integer', 400)
  }
  return id
}

// Staff can access any account; customers only their own.
const assertCanAccess = async (req: Request, accountId: number) => {
  const account = await prisma.account.findUnique({
    where: { id: accountId }
  })

  if (!account) {
    throw new AppError(`Account ${accountId} not found`, 404)
  }

  const isStaff =
    req.user?.role === 'teller' || req.user?.role === 'admin'

  if (!isStaff && account.customerId !== req.user?.sub) {
    throw new AppError(`Account ${accountId} not found`, 404)
  }

  return account
}

// GET /api/accounts
export const getAccounts = async (req: Request, res: Response): Promise<void> => {
  const { type, minBalance } = req.query

  const where: Prisma.AccountWhereInput = {}

  const isStaff =
    req.user?.role === 'teller' || req.user?.role === 'admin'

  if (!isStaff) {
    where.customerId = req.user!.sub
  }

  if (typeof type === 'string') {
    if (!VALID_TYPES.includes(type)) {
      throw new AppError(`type must be one of: ${VALID_TYPES.join(', ')}`, 400)
    }
    where.accountType = type as Prisma.AccountWhereInput['accountType']
  }

  if (typeof minBalance === 'string') {
    const min = Number(minBalance)
    if (isNaN(min)) throw new AppError('minBalance must be a number', 400)
    where.balance = { gte: min }
  }

  const accounts = await prisma.account.findMany({
    where,
    orderBy: { createdAt: 'asc' }
  })

  res.json({ success: true, data: accounts })
}

// GET /api/accounts/:id
export const getAccountById = async (req: Request, res: Response): Promise<void> => {
  const id = parseId(req.params.id)
  const account = await assertCanAccess(req, id)

  res.json({ success: true, data: account })
}

// GET /api/accounts/summary
export const getSummary = async (req: Request, res: Response): Promise<void> => {
  const isStaff =
    req.user?.role === 'teller' || req.user?.role === 'admin'

  const where: Prisma.AccountWhereInput = {}

  if (!isStaff) {
    where.customerId = req.user!.sub
  }

  const [total, active, stats] = await Promise.all([
    prisma.account.count({ where }),
    prisma.account.count({ where: { ...where, isActive: true } }),
    prisma.account.aggregate({
      where,
      _sum: { balance: true },
      _max: { balance: true }
    })
  ])

  res.json({
    success: true,
    data: {
      totalAccounts: total,
      activeAccounts: active,
      totalBalance: stats._sum.balance,
      highestBalance: stats._max.balance
    }
  })
}

// POST /api/accounts
export const createAccount = async (req: Request, res: Response): Promise<void> => {
  const { customerId, accountType, initialDeposit = 0 } = req.body

  const isStaff =
    req.user?.role === 'teller' || req.user?.role === 'admin'

  const ownerId = isStaff ? customerId : req.user!.sub

  if (!Number.isInteger(ownerId)) {
    throw new AppError('A valid customerId is required', 400)
  }

  if (!VALID_TYPES.includes(accountType)) {
    throw new AppError(`accountType must be one of: ${VALID_TYPES.join(', ')}`, 400)
  }

  if (typeof initialDeposit !== 'number' || initialDeposit < 0) {
    throw new AppError('initialDeposit must be a non-negative number', 400)
  }

  const customer = await prisma.customer.findUnique({
    where: { id: ownerId }
  })

  if (!customer) {
    throw new AppError(`Customer ${ownerId} not found`, 404)
  }

  const accountNumber = String(
    Math.floor(1_000_000_000 + Math.random() * 9_000_000_000)
  )

  // Create the account and its opening-deposit record together, atomically
  const account = await prisma.$transaction(async tx => {
    const created = await tx.account.create({
      data: {
        customerId: ownerId,
        accountType,
        accountNumber,
        balance: initialDeposit
      }
    })

    if (initialDeposit > 0) {
      await tx.transaction.create({
        data: {
          accountId: created.id,
          type: 'deposit',
          amount: initialDeposit,
          description: 'Opening deposit'
        }
      })
    }

    return created
  })

  res.status(201).json({ success: true, data: account })
}

// PATCH /api/accounts/:id/deposit
export const deposit = async (req: Request, res: Response): Promise<void> => {
  const id = parseId(req.params.id)
  const { amount } = req.body

  if (typeof amount !== 'number' || amount <= 0) {
    throw new AppError('amount must be a positive number', 400)
  }

  const account = await assertCanAccess(req, id)

  if (!account.isActive) {
    throw new AppError('Cannot deposit into an inactive account', 403)
  }

  const updated = await prisma.$transaction(async tx => {
    const result = await tx.account.update({
      where: { id },
      data: { balance: { increment: amount } }
    })

    await tx.transaction.create({
      data: {
        accountId: id,
        type: 'deposit',
        amount,
        description: 'Deposit'
      }
    })

    return result
  })

  res.json({
    success: true,
    data: updated,
    message: `Deposited ₦${amount.toLocaleString()}`
  })
}

// PATCH /api/accounts/:id/withdraw
export const withdraw = async (req: Request, res: Response): Promise<void> => {
  const id = parseId(req.params.id)
  const { amount } = req.body

  if (typeof amount !== 'number' || amount <= 0) {
    throw new AppError('amount must be a positive number', 400)
  }

  await assertCanAccess(req, id)

  const updated = await prisma.$transaction(async tx => {
    // Conditional update: only succeeds if the account is active AND
    // has enough money. The check and the change are ONE atomic statement.
    const result = await tx.account.updateMany({
      where: { id, isActive: true, balance: { gte: amount } },
      data: { balance: { decrement: amount } }
    })

    if (result.count === 0) {
      const account = await tx.account.findUnique({ where: { id } })

      if (!account) {
        throw new AppError(`Account ${id} not found`, 404)
      }

      if (!account.isActive) {
        throw new AppError('Cannot withdraw from an inactive account', 403)
      }

      throw new AppError('Insufficient funds', 422)
    }

    await tx.transaction.create({
      data: {
        accountId: id,
        type: 'withdrawal',
        amount,
        description: 'Withdrawal'
      }
    })

    return tx.account.findUniqueOrThrow({ where: { id } })
  })

  res.json({
    success: true,
    data: updated,
    message: `Withdrew ₦${amount.toLocaleString()}`
  })
}

// POST /api/accounts/transfer
export const transfer = async (req: Request, res: Response): Promise<void> => {
  const { fromId, toId, amount } = req.body

  if (!Number.isInteger(fromId) || !Number.isInteger(toId)) {
    throw new AppError('fromId and toId must be integers', 400)
  }

  if (typeof amount !== 'number' || amount <= 0) {
    throw new AppError('amount must be a positive number', 400)
  }

  if (fromId === toId) {
    throw new AppError('Cannot transfer to the same account', 400)
  }

  // The sender must own the account unless they are staff.
  await assertCanAccess(req, fromId)

  const result = await prisma.$transaction(async tx => {
    // Debit: succeeds only if sender is active and has enough funds
    const debit = await tx.account.updateMany({
      where: { id: fromId, isActive: true, balance: { gte: amount } },
      data: { balance: { decrement: amount } }
    })

    if (debit.count === 0) {
      const sender = await tx.account.findUnique({
        where: { id: fromId }
      })

      if (!sender) {
        throw new AppError(`Account ${fromId} not found`, 404)
      }

      if (!sender.isActive) {
        throw new AppError('Sender account is inactive', 403)
      }

      throw new AppError('Insufficient funds', 422)
    }

    // Credit: receiver does not need to belong to the sender.
    const credit = await tx.account.updateMany({
      where: { id: toId, isActive: true },
      data: { balance: { increment: amount } }
    })

    if (credit.count === 0) {
      // Throwing here ROLLS BACK the debit above.
      throw new AppError(`Receiving account ${toId} not found or inactive`, 404)
    }

    await tx.transaction.createMany({
      data: [
        {
          accountId: fromId,
          type: 'transfer_out',
          amount,
          description: `Transfer to account ${toId}`
        },
        {
          accountId: toId,
          type: 'transfer_in',
          amount,
          description: `Transfer from account ${fromId}`
        }
      ]
    })

    return {
      from: await tx.account.findUniqueOrThrow({ where: { id: fromId } }),
      to: await tx.account.findUniqueOrThrow({ where: { id: toId } })
    }
  })

  res.json({
    success: true,
    data: result,
    message: `Transferred ₦${amount.toLocaleString()}`
  })
}

// PATCH /api/accounts/:id/deactivate
export const deactivateAccount = async (req: Request, res: Response): Promise<void> => {
  const id = parseId(req.params.id)

  await assertCanAccess(req, id)

  const account = await prisma.account.update({
    where: { id },
    data: { isActive: false }
  })

  res.json({
    success: true,
    data: account,
    message: 'Account deactivated'
  })
}

// PATCH /api/accounts/:id/reactivate
export const reactivateAccount = async (req: Request, res: Response): Promise<void> => {
  const id = parseId(req.params.id)

  await assertCanAccess(req, id)

  const account = await prisma.account.update({
    where: { id },
    data: { isActive: true }
  })

  res.json({
    success: true,
    data: account,
    message: 'Account reactivated'
  })
}

// GET /api/accounts/:id/transactions
export const getTransactions = async (
  req: Request,
  res: Response
): Promise<void> => {
  const id = parseId(req.params.id)
  const { type } = req.query

  await assertCanAccess(req, id)

  const validTypes = [
    'deposit',
    'withdrawal',
    'transfer_in',
    'transfer_out'
  ]

  // Validate the optional type query parameter
  if (
    type !== undefined &&
    (typeof type !== 'string' || !validTypes.includes(type))
  ) {
    throw new AppError(
      `type must be one of: ${validTypes.join(', ')}`,
      400
    )
  }

  const transactions = await prisma.transaction.findMany({
    where: {
      accountId: id,
      ...(typeof type === 'string'
        ? {
            type: type as Prisma.TransactionWhereInput['type']
          }
        : {})
    },
    orderBy: {
      createdAt: 'desc'
    },
    take: 50
  })

  res.json({
    success: true,
    data: transactions
  })
}
