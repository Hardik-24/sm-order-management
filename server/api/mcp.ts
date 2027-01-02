import { defineEventHandler, getHeader, getMethod, getQuery, getRequestIP, readBody, setResponseHeader, setResponseStatus } from 'h3'
import { prisma } from '~~/server/utils/prisma'
import { constantTimeEquals, getOAuthConfig, verifyOAuthToken } from '~~/server/utils/mcpOAuth'

const PROTOCOL_VERSION = '2025-03-26'
const MAX_AUTH_FAILURES = 5
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000
const failedAttemptsByIp = new Map<string, { count: number; resetAt: number }>()

function getClientIp(event: any): string {
  return (getRequestIP(event, { xForwardedFor: true }) || 'unknown').trim()
}

function isAuthorized(event: any): { ok: boolean; status: number; message: string } {
  const secret = (process.env.MCP_SECRET_TOKEN || '').trim()
  const oauth = getOAuthConfig()
  const oauthConfigured = Boolean(oauth.clientId && oauth.clientSecret)

  if (!secret && !oauthConfigured) {
    return {
      ok: false,
      status: 503,
      message: 'MCP endpoint is disabled: configure MCP OAuth or MCP_SECRET_TOKEN.'
    }
  }

  const ip = getClientIp(event)
  const now = Date.now()
  const rec = failedAttemptsByIp.get(ip)
  if (rec && now < rec.resetAt && rec.count >= MAX_AUTH_FAILURES) {
    return {
      ok: false,
      status: 429,
      message: 'Too many failed authentication attempts. Try again later.'
    }
  }

  const authHeader = (getHeader(event, 'authorization') || '').trim()
  const headerToken = (getHeader(event, 'x-mcp-token') || '').trim()

  let candidate = ''
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    candidate = authHeader.slice(7).trim()
  } else if (headerToken) {
    candidate = headerToken
  }

  const validStatic = Boolean(secret && candidate && constantTimeEquals(candidate, secret))
  const validOAuth = Boolean(oauthConfigured && candidate && verifyOAuthToken(candidate, 'access'))

  if (!validStatic && !validOAuth) {
    const nextCount = rec && now < rec.resetAt ? rec.count + 1 : 1
    failedAttemptsByIp.set(ip, { count: nextCount, resetAt: now + LOCKOUT_WINDOW_MS })
    return { ok: false, status: 401, message: 'Unauthorized: invalid or missing MCP Bearer token.' }
  }

  failedAttemptsByIp.delete(ip)
  return { ok: true, status: 200, message: 'OK' }
}

function safeJson(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, v) => (typeof v === 'bigint' ? v.toString() : v),
    2
  )
}

// Order-only privacy-safe tools: includes selling rates & order totals; no purchase costs, margins, Busy/Tally internals, or contact/tax PII.
const TOOLS = [
  {
    name: 'get_daily_counts',
    description:
      'Get aggregate operational counts for today and current pending order/batch pipeline stages (orders, batches, approval, packing, billing, delivery, ack pending).',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'get_orders_summary',
    description:
      'Search or list recent OMS orders/batches with orderNumber, customer name, item/unit counts, order totalAmount, and Packing/Billing/Delivery status (no purchase costs or contact info).',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Optional orderNumber or customer name filter.' },
        onlyBatches: { type: 'boolean', description: 'Set true to return only child fulfillment batches.' },
        onlyMaster: { type: 'boolean', description: 'Set true to return only master/unsplit orders.' },
        limit: { type: 'number', description: 'Max rows to return (1-50, default 20).' }
      }
    }
  },
  {
    name: 'get_order_details',
    description:
      'Get full product names, SKUs, quantities (ordered, approved, packed, billed), selling rates/totals (unitPrice, discount, taxRate, taxAmount, totalPrice, order totalAmount), plus workflow & batch status for a specific orderNumber.',
    inputSchema: {
      type: 'object',
      properties: {
        orderNumber: {
          type: 'string',
          description: 'Exact or partial orderNumber (e.g. "SO-1042" or "SO-1042-B1").'
        }
      },
      required: ['orderNumber']
    }
  }
]

async function executeTool(name: string, args: Record<string, any> = {}) {
  if (name === 'get_daily_counts') {
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)

    const [
      ordersToday,
      batchesToday,
      pendingApproval,
      packingPending,
      billingPending,
      outForDelivery,
      ackPending
    ] = await Promise.all([
      prisma.order.count({ where: { parentOrderId: null, createdAt: { gte: startOfToday } } }),
      prisma.order.count({ where: { parentOrderId: { not: null }, createdAt: { gte: startOfToday } } }),
      prisma.order.count({ where: { parentOrderId: null, isApproved: false } }),
      prisma.packingStatus.count({ where: { status: { not: 'PACKED' } } }),
      prisma.billingStatus.count({ where: { status: { not: 'GENERATED' } } }),
      prisma.deliveryStatus.count({ where: { status: 'DISPATCHED' } }),
      prisma.deliveryStatus.count({ where: { status: 'DELIVERED', ackReceived: false } })
    ])

    return {
      date: startOfToday.toISOString().slice(0, 10),
      ordersToday,
      batchesToday,
      pendingApproval,
      packingPending,
      billingPending,
      outForDelivery,
      ackPending
    }
  }

  if (name === 'get_orders_summary') {
    const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 50)
    const search = typeof args.search === 'string' ? args.search.trim() : ''
    const where: any = {}
    if (args.onlyBatches) where.parentOrderId = { not: null }
    else if (args.onlyMaster) where.parentOrderId = null

    if (search) {
      where.OR = [
        { orderNumber: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } }
      ]
    }

    const orders = await prisma.order.findMany({
      where,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        orderNumber: true,
        batchNumber: true,
        isBatchOnHold: true,
        isUrgent: true,
        isApproved: true,
        overallStatus: true,
        totalAmount: true,
        createdAt: true,
        customer: { select: { name: true } },
        items: { select: { quantity: true } },
        packingStatus: { select: { status: true } },
        billingStatus: { select: { status: true, invoiceNumber: true } },
        deliveryStatus: { select: { status: true, ackReceived: true } }
      }
    })

    return {
      count: orders.length,
      orders: orders.map((o) => ({
        orderNumber: o.orderNumber,
        customerName: o.customer?.name || null,
        batchNumber: o.batchNumber,
        isBatchOnHold: o.isBatchOnHold,
        isUrgent: o.isUrgent,
        isApproved: o.isApproved,
        overallStatus: o.overallStatus,
        totalAmount: Number(o.totalAmount || 0),
        createdAt: o.createdAt,
        itemCount: o.items.length,
        totalQuantity: o.items.reduce((sum, i) => sum + (i.quantity || 0), 0),
        packingStatus: o.packingStatus?.status || 'PENDING',
        billingStatus: o.billingStatus?.status || 'PENDING',
        invoiceNumber: o.billingStatus?.invoiceNumber || null,
        deliveryStatus: o.deliveryStatus?.status || 'PENDING',
        ackReceived: o.deliveryStatus?.ackReceived ?? false
      }))
    }
  }

  if (name === 'get_order_details') {
    const orderNumber = typeof args.orderNumber === 'string' ? args.orderNumber.trim() : ''
    if (!orderNumber) {
      throw new Error('orderNumber is required.')
    }

    const selectFields = {
      orderNumber: true,
      orderDate: true,
      requiredDeliveryDate: true,
      isUrgent: true,
      isApproved: true,
      overallStatus: true,
      parentOrderId: true,
      batchNumber: true,
      batchCount: true,
      isBatchOnHold: true,
      totalAmount: true,
      notes: true,
      customer: { select: { name: true } },
      packingStatus: { select: { status: true } },
      billingStatus: { select: { status: true, invoiceNumber: true } },
      deliveryStatus: { select: { status: true, ackReceived: true } },
      items: {
        select: {
          sku: true,
          productName: true,
          quantity: true,
          approvedQuantity: true,
          packedQuantity: true,
          billedQuantity: true,
          unitPrice: true,
          discount: true,
          taxRate: true,
          taxAmount: true,
          totalPrice: true,
          isTaxInclusive: true,
          isPacked: true,
          isShortClosed: true,
          itemNotes: true
        }
      },
      batches: {
        orderBy: { batchNumber: 'asc' as const },
        select: {
          orderNumber: true,
          batchNumber: true,
          isBatchOnHold: true,
          totalAmount: true,
          packingStatus: { select: { status: true } },
          billingStatus: { select: { status: true, invoiceNumber: true } },
          deliveryStatus: { select: { status: true, ackReceived: true } }
        }
      }
    }

    let order = await prisma.order.findFirst({
      where: { orderNumber: { equals: orderNumber, mode: 'insensitive' } },
      select: selectFields
    })

    if (!order) {
      order = await prisma.order.findFirst({
        where: { orderNumber: { contains: orderNumber, mode: 'insensitive' } },
        orderBy: { createdAt: 'desc' },
        select: selectFields
      })
    }

    if (!order) {
      return { found: false, message: `No order found matching "${orderNumber}".` }
    }

    return {
      found: true,
      orderNumber: order.orderNumber,
      customerName: order.customer?.name || null,
      orderDate: order.orderDate,
      requiredDeliveryDate: order.requiredDeliveryDate,
      isUrgent: order.isUrgent,
      isApproved: order.isApproved,
      overallStatus: order.overallStatus,
      isBatch: Boolean(order.parentOrderId),
      batchNumber: order.batchNumber,
      batchCount: order.batchCount,
      isBatchOnHold: order.isBatchOnHold,
      totalAmount: Number(order.totalAmount || 0),
      notes: order.notes,
      packingStatus: order.packingStatus?.status || 'PENDING',
      billingStatus: order.billingStatus?.status || 'PENDING',
      invoiceNumber: order.billingStatus?.invoiceNumber || null,
      deliveryStatus: order.deliveryStatus?.status || 'PENDING',
      ackReceived: order.deliveryStatus?.ackReceived ?? false,
      totalQuantity: order.items.reduce((sum, i) => sum + (i.quantity || 0), 0),
      items: order.items.map((i) => ({
        ...i,
        unitPrice: Number(i.unitPrice || 0),
        discount: Number(i.discount || 0),
        taxRate: Number(i.taxRate || 0),
        taxAmount: Number(i.taxAmount || 0),
        totalPrice: Number(i.totalPrice || 0)
      })),
      batches: order.batches.map((b) => ({
        orderNumber: b.orderNumber,
        batchNumber: b.batchNumber,
        isBatchOnHold: b.isBatchOnHold,
        totalAmount: Number(b.totalAmount || 0),
        packingStatus: b.packingStatus?.status || 'PENDING',
        billingStatus: b.billingStatus?.status || 'PENDING',
        invoiceNumber: b.billingStatus?.invoiceNumber || null,
        deliveryStatus: b.deliveryStatus?.status || 'PENDING',
        ackReceived: b.deliveryStatus?.ackReceived ?? false
      }))
    }
  }

  throw new Error(`Unknown tool: ${name}`)
}

async function handleRpcMessage(msg: any): Promise<any | null> {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: msg?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' }
    }
  }

  const hasId = msg.id !== undefined && msg.id !== null

  if (msg.method.startsWith('notifications/') || !hasId) {
    return null
  }

  try {
    if (msg.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'smflow-orders-readonly-mcp',
            version: '1.2.0'
          }
        }
      }
    }

    if (msg.method === 'ping') {
      return { jsonrpc: '2.0', id: msg.id, result: {} }
    }

    if (msg.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: { tools: TOOLS }
      }
    }

    if (msg.method === 'tools/call') {
      const toolName = msg.params?.name
      const toolArgs = msg.params?.arguments || {}
      const data = await executeTool(toolName, toolArgs)
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          content: [{ type: 'text', text: safeJson(data) }]
        }
      }
    }

    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: -32601, message: `Method not found: ${msg.method}` }
    }
  } catch (err: any) {
    if (msg.method === 'tools/call') {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err?.message || 'Tool execution error' }]
        }
      }
    }
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: -32603, message: err?.message || 'Internal error' }
    }
  }
}

export default defineEventHandler(async (event) => {
  const method = getMethod(event)

  if (method === 'OPTIONS') {
    setResponseStatus(event, 204)
    return ''
  }

  const auth = isAuthorized(event)
  if (!auth.ok) {
    setResponseStatus(event, auth.status)
    return { error: auth.message }
  }

  if (method === 'GET') {
    const q = getQuery(event)
    if (q.health === '1') {
      return { ok: true, server: 'smflow-orders-readonly-mcp', protocolVersion: PROTOCOL_VERSION }
    }
    setResponseStatus(event, 405)
    return { error: 'Method Not Allowed (stateless MCP server uses POST).' }
  }

  if (method === 'DELETE') {
    setResponseStatus(event, 200)
    return { ok: true }
  }

  if (method !== 'POST') {
    setResponseStatus(event, 405)
    return { error: 'Method Not Allowed' }
  }

  const body = await readBody(event)
  setResponseHeader(event, 'Content-Type', 'application/json')

  if (Array.isArray(body)) {
    const results = (await Promise.all(body.map(handleRpcMessage))).filter((r) => r !== null)
    if (results.length === 0) {
      setResponseStatus(event, 202)
      return ''
    }
    return results
  }

  const result = await handleRpcMessage(body)
  if (result === null) {
    setResponseStatus(event, 202)
    return ''
  }

  return result
})
