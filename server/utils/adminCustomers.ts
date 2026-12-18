import type { H3Event } from 'h3'
import { getUserFromEvent } from './auth'
import { prisma } from './prisma'

export interface RestrictedAdminCustomers {
  ids: string[]
  namesLower: Set<string>
  codesLower: Set<string>
}

/**
 * Checks whether the current user is allowed to view Admin-managed customers.
 * Returns null if allowed (ADMIN or canViewAdminCustomers = true),
 * or the restricted customer IDs, lowercased names, and lowercased codes if hidden.
 */
export async function getRestrictedAdminCustomers(event: H3Event): Promise<RestrictedAdminCustomers | null> {
  const sessionUser = await getUserFromEvent(event)
  if (!sessionUser) return null
  if (sessionUser.role === 'ADMIN') return null

  const dbUser = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: { role: true, actionPermissions: true }
  })

  if (!dbUser || dbUser.role === 'ADMIN') return null

  const perms = (dbUser.actionPermissions && typeof dbUser.actionPermissions === 'object')
    ? (dbUser.actionPermissions as Record<string, any>)
    : {}

  if (perms.canViewAdminCustomers === true) {
    return null
  }

  const adminCustomers = await prisma.customer.findMany({
    where: {
      customerManager: {
        role: 'ADMIN'
      }
    },
    select: {
      id: true,
      name: true,
      company: true,
      customerCode: true
    }
  })

  const ids: string[] = []
  const namesLower = new Set<string>()
  const codesLower = new Set<string>()

  for (const c of adminCustomers) {
    ids.push(c.id)
    if (c.name) namesLower.add(c.name.trim().toLowerCase())
    if (c.company) namesLower.add(c.company.trim().toLowerCase())
    if (c.customerCode) codesLower.add(c.customerCode.trim().toLowerCase())
  }

  return { ids, namesLower, codesLower }
}

export function isRestrictedPartyMatch(
  restricted: RestrictedAdminCustomers | null,
  name?: string | null,
  code?: string | null
): boolean {
  if (!restricted || restricted.ids.length === 0) return false
  if (code && restricted.codesLower.has(String(code).trim().toLowerCase())) return true
  if (name && restricted.namesLower.has(String(name).trim().toLowerCase())) return true
  return false
}
