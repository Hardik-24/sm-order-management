// Prisma Client Singleton for Nuxt server routes
import { PrismaClient } from '@prisma/client'

let prisma: PrismaClient

declare global {
  var __prisma: PrismaClient | undefined
}

export function getPrisma(): PrismaClient {
  if (process.env.NODE_ENV === 'production') {
    if (!prisma) prisma = new PrismaClient()
    return prisma
  }
  if (!global.__prisma) {
    global.__prisma = new PrismaClient()
  }
  return global.__prisma
}

export function resetPrisma(): PrismaClient {
  if (global.__prisma) {
    try { global.__prisma.$disconnect().catch(() => {}) } catch {}
  }
  if (prisma && prisma !== global.__prisma) {
    try { prisma.$disconnect().catch(() => {}) } catch {}
  }
  const next = new PrismaClient()
  if (process.env.NODE_ENV !== 'production') {
    global.__prisma = next
  }
  prisma = next
  return next
}

prisma = getPrisma()

export { prisma }
export default prisma
