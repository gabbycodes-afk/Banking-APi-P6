
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcrypt'

const prisma = new PrismaClient()

async function main() {
  // Clear existing data (children before parents)
  await prisma.transaction.deleteMany()
  await prisma.account.deleteMany()
  await prisma.customer.deleteMany()

  const passwordHash = await bcrypt.hash('Password123', 12)

  // Create Chidi with three accounts
  const chidi = await prisma.customer.create({
    data: {
      firstName: 'Chidi',
      lastName: 'Okonkwo',
      email: 'chidi@email.com',
      passwordHash,
      accounts: {
        create: [
          {
            accountNumber: '0123456789',
            accountType: 'savings',
            balance: 250000
          },
          {
            accountNumber: '0123456790',
            accountType: 'current',
            balance: 180000
          },
          {
            accountNumber: '0123456791',
            accountType: 'fixed',
            balance: 1000000
          }
        ]
      }
    }
  })

  console.log(`Seeded customer ${chidi.firstName} with 3 accounts`)

  // Create an admin for testing
  await prisma.customer.create({
    data: {
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin@bank.com',
      passwordHash,
      role: 'admin'
    }
  })

  console.log('Seeded admin user')
}

main()
  .catch(error => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
