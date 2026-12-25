import { defineEventHandler, readBody } from 'h3'
import { getPrisma, resetPrisma } from '~~/server/utils/prisma'
import { requireAuth } from '~~/server/utils/auth'

export interface InventoryCheckRequest {
  items: Array<{
    articleNumber: string
    quantity: number
  }>
}

export interface InventoryItemStatus {
  articleNumber: string
  productId?: string
  existsInDb: boolean
  stock: number
  inStock: boolean // true if exists and stock >= quantity and stock > 0
  status: 'IN_STOCK' | 'AGAINST_ORDER'
}

export default defineEventHandler(async (event) => {
  requireAuth(event)
  try {
    const body = await readBody<InventoryCheckRequest>(event)
    const items = body?.items || []

    if (!Array.isArray(items) || items.length === 0) {
      return { success: true, results: {} }
    }

    const requestedSkus = items
      .map(it => String(it.articleNumber || '').trim())
      .filter(art => art && art !== '.' && art !== '-')

    if (requestedSkus.length === 0) {
      return { success: true, results: {} }
    }

    const cleanSkus = requestedSkus.map(s => s.replace(/[^a-zA-Z0-9]/g, '')).filter(Boolean)
    const allSkusToSearch = Array.from(new Set([...requestedSkus, ...cleanSkus]))

    let p = getPrisma()
    let dbProducts: Array<{ id: string, sku: string, stock: number, isActive: boolean }> = []

    try {
      dbProducts = await p.product.findMany({
        where: {
          sku: { in: allSkusToSearch, mode: 'insensitive' }
        },
        select: {
          id: true,
          sku: true,
          stock: true,
          isActive: true
        }
      })
    } catch (dbErr: any) {
      console.warn('Initial DB check failed, resetting prisma connection pool...', dbErr?.message)
      p = resetPrisma()
      dbProducts = await p.product.findMany({
        where: {
          sku: { in: allSkusToSearch, mode: 'insensitive' }
        },
        select: {
          id: true,
          sku: true,
          stock: true,
          isActive: true
        }
      })
    }

    // Map by lowercased SKU (preferring active products) and unambiguous clean alphanumeric SKU
    const exactMap = new Map<string, { id: string, stock: number, isActive: boolean }>()
    const cleanMap = new Map<string, { id: string, skuLower: string, stock: number, isActive: boolean } | 'AMBIGUOUS'>()

    for (const prod of dbProducts) {
      const lower = prod.sku.trim().toLowerCase()
      const clean = lower.replace(/[^a-z0-9]/g, '')
      const entry = {
        id: prod.id,
        stock: Number(prod.stock || 0),
        isActive: prod.isActive
      }

      const prevExact = exactMap.get(lower)
      if (!prevExact || (!prevExact.isActive && entry.isActive)) {
        exactMap.set(lower, entry)
      }

      if (clean) {
        const prevClean = cleanMap.get(clean)
        if (!prevClean) {
          cleanMap.set(clean, { skuLower: lower, ...entry })
        } else if (prevClean !== 'AMBIGUOUS') {
          if (prevClean.skuLower === lower) {
            if (!prevClean.isActive && entry.isActive) {
              cleanMap.set(clean, { skuLower: lower, ...entry })
            }
          } else if (prevClean.isActive !== entry.isActive) {
            // Prefer the active SKU over an inactive duplicate
            if (entry.isActive) {
              cleanMap.set(clean, { skuLower: lower, ...entry })
            }
          } else {
            // Two different SKUs with the same status collide on cleanKey — don't guess
            cleanMap.set(clean, 'AMBIGUOUS')
          }
        }
      }
    }

    // Build results for each requested item
    const results: Record<string, InventoryItemStatus> = {}

    for (const item of items) {
      const art = String(item.articleNumber || '').trim()
      const reqQty = Number(item.quantity || 1)
      const lowerKey = art.toLowerCase()
      const cleanKey = lowerKey.replace(/[^a-z0-9]/g, '')

      const cleanMatch = cleanKey ? cleanMap.get(cleanKey) : undefined
      const found = exactMap.get(lowerKey) || (cleanMatch && cleanMatch !== 'AMBIGUOUS' ? cleanMatch : undefined)
      if (found) {
        const inStock = found.stock >= reqQty && found.stock > 0
        const statusItem: InventoryItemStatus = {
          articleNumber: art,
          productId: found.id,
          existsInDb: true,
          stock: found.stock,
          inStock,
          status: inStock ? 'IN_STOCK' : 'AGAINST_ORDER'
        }
        results[art] = statusItem
        results[art.toUpperCase()] = statusItem
      } else {
        // Not found in Supabase DB -> against order
        const statusItem: InventoryItemStatus = {
          articleNumber: art,
          existsInDb: false,
          stock: 0,
          inStock: false,
          status: 'AGAINST_ORDER'
        }
        results[art] = statusItem
        results[art.toUpperCase()] = statusItem
      }
    }

    return {
      success: true,
      results
    }
  } catch (err: any) {
    console.error('Error checking inventory for quotations:', err)
    return {
      success: false,
      error: err.message || 'Failed to check inventory',
      results: {}
    }
  }
})
