
import { Request, Response } from 'express'
import bcrypt from 'bcrypt'
import { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { AppError } from '../middleware/errorHandler.js'

// GET /api/customers/:id
export const getCustomerById = async (
  req: Request,
  res: Response
): Promise<void> => {
  const id = Number(req.params.id)

  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Customer id must be a positive integer', 400)
  }

  const customer = await prisma.customer.findUnique({
    where: { id },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      createdAt: true,
      accounts: true
    }
  })

  if (!customer) {
    throw new AppError(`Customer ${id} not found`, 404)
  }

  const totalBalance = customer.accounts.reduce(
    (total, account) => total.add(account.balance),
    new Prisma.Decimal(0)
  )

  res.json({
    success: true,
    data: {
      ...customer,
      totalBalance
    }
  })
}

// POST /api/customers
export const createCustomer = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { firstName, lastName, email, password } = req.body

  if (typeof firstName !== 'string' || !firstName.trim()) {
    throw new AppError('First name is required', 400)
  }

  if (typeof lastName !== 'string' || !lastName.trim()) {
    throw new AppError('Last name is required', 400)
  }

  if (typeof email !== 'string' || !email.trim()) {
    throw new AppError('Email is required', 400)
  }

  if (typeof password !== 'string' || password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400)
  }

  const passwordHash = await bcrypt.hash(password, 12)

  try {
    const customer = await prisma.customer.create({
      data: {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        passwordHash
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        role: true,
        createdAt: true
      }
    })

    res.status(201).json({
      success: true,
      data: customer
    })
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new AppError(
        'A customer with this email already exists',
        409
      )
    }

    throw error
  }
}


// PATCH /api/customers/:id/role
export const updateCustomerRole = async (
  req: Request,
  res: Response
): Promise<void> => {
  const id = Number(req.params.id)
  const { role } = req.body

  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Customer id must be a positive integer', 400)
  }

  if (role !== 'teller') {
    throw new AppError('Only promotion to teller is allowed', 400)
  }

  const customer = await prisma.customer.findUnique({
    where: { id }
  })

  if (!customer) {
    throw new AppError(`Customer ${id} not found`, 404)
  }

  const updatedCustomer = await prisma.customer.update({
    where: { id },
    data: { role: 'teller' },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true
    }
  })

  res.json({
    success: true,
    data: updatedCustomer
  })
}


// GET /api/customers
export const getAllCustomers = async (
  req: Request,
  res: Response
): Promise<void> => {
  const customers = await prisma.customer.findMany({
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      createdAt: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  })

  res.json({
    success: true,
    count: customers.length,
    data: customers
  })
}
