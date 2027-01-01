import { defineEventHandler, getHeader, getMethod, getQuery, readBody, setResponseHeader, setResponseStatus } from 'h3'
import { timingSafeEqual } from 'node:crypto'
import { prisma } from '~~/server/utils/prisma'

const PROTOCOL_VERSION = '2025-03-26'

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function isAuthorized(event: any): { ok: boolean; status: number; message: string } {
  const secret = (process.env.MCP_SECRET_TOKEN || '').trim()
  if (!secret) {
    return {
      ok: false,
      status: 503,
      message: 'MCP endpoint is disabled: MCP_SECRET_TOKEN is not configured.'
    }
  }

  const authHeader = (getHeader(event, 'authorization') || '').trim()
  const headerToken = (getHeader(event, 'x-mcp-token') || '').trim()
  const query = getQuery(event)
  const queryToken = typeof query.token === 'string' ? query.token.trim() : ''

  let candidate = ''
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    candidate = authHeader.slice(7).trim()
  } else if (headerToken) {
    candidate = headerToken
  } else if (queryToken) {
    candidate = queryToken
  }

  if (!candidate || !constantTimeEquals(candidate, secret)) {
    return { ok: false, status: 401, message: 'Unauthorized: invalid or missing MCP token.' }
  }

  return { ok: true, status: 200, message: 'OK' }
}

function safeJson(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, v) => (typeof v === 'bigint' ? v.toString() : v),
    2
  )
}

// Curated, privacy-safe tools only: no raw SQL, no user/auth tables, no rates/margins/amounts, no PII beyond customer name.
const TOOLS = [
  {
    name: 'get_daily_counts',
    description:
      'Get aggregate operational counts for today and current pending pipeline stages (orders, batches, packing, billing, delivery, ack pending). Returns pure counts only.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'get_orders_summary',
    description:
      'Fetch recent OMS orders or batches with orderNumber, customer name, dates, and Packing/Billing/Delivery status (no amounts, rates, or contact details).',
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
    name: 'get_busy_tally_reconciliation',
    description:
      'Compare recent Busy vouchers (voucher number, type, date, customer name) against Tally posted status and the Tally voucher queue (no amounts or rates).',
    inputSchema: {
      type: 'object',
      properties: {
        voucherType: {
          type: 'string',
          description: 'Optional filter: "Sales" or "Purchase" (or leave empty for all).'
        },
        onlyUnposted: {
          type: 'boolean',
          description: 'If true, returns only Busy vouchers not yet recorded as posted to Tally.'
        },
        limit: { type: 'number', description: 'Max vouchers to return (1-50, default 25).' }
      }
    }
  },
  {
    name: 'get_sync_health',
    description:
      'Check Sync Agent & Tally connection status (tally_sync_agent_status) and Tally voucher queue counts.',
    inputSchema: {
      type: 'object',
      properties: {}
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
      billingReady,
      outForDelivery,
      ackPending
    ] = await Promise.all([
      prisma.order.count({ where: { parentOrderId: null, createdAt: { gte: startOfToday } } }),
      prisma.order.count({ where: { parentOrderId: { not: null }, createdAt: { gte: startOfToday } } }),
      prisma.order.count({ where: { parentOrderId: null, isApproved: false } }),
      prisma.packingStatus.count({ where: { status: { notIn: ['PACKED', 'COMPLETED'] } } }),
      prisma.billingStatus.count({ where: { status: { not: 'GENERATED' } } }),
      prisma.deliveryStatus.count({ where: { status: { in: ['OUT_FOR_DELIVERY', 'DISPATCHED'] } } }),
      prisma.deliveryStatus.count({ where: { status: 'DELIVERED', ackReceived: false } })
    ])

    return {
      date: startOfToday.toISOString().slice(0, 10),
      ordersToday,
      batchesToday,
      pendingApproval,
      packingPending,
      billingPending: billingReady,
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
        isApproved: true,
        createdAt: true,
        customer: { select: { name: true } },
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
        isApproved: o.isApproved,
        createdAt: o.createdAt,
        packingStatus: o.packingStatus?.status || 'PENDING',
        billingStatus: o.billingStatus?.status || 'PENDING',
        invoiceNumber: o.billingStatus?.invoiceNumber || null,
        deliveryStatus: o.deliveryStatus?.status || 'PENDING',
        ackReceived: o.deliveryStatus?.ackReceived ?? false
      }))
    }
  }

  if (name === 'get_busy_tally_reconciliation') {
    const limit = Math.min(Math.max(Number(args.limit) || 25, 1), 50)
    const voucherType = typeof args.voucherType === 'string' ? args.voucherType.trim() : ''
    const onlyUnposted = Boolean(args.onlyUnposted)

    const [postedSetting, queueRows, busyVouchers] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: 'BUSY_TALLY_POSTED_VOUCHERS' } }),
      prisma.$queryRawUnsafe(`
        SELECT voucher_no AS "voucherNo", voucher_type AS "voucherType", status, error_message AS "errorMessage", updated_at AS "updatedAt"
        FROM tally_voucher_queue
        ORDER BY updated_at DESC
        LIMIT 30
      `),
      prisma.$queryRawUnsafe(
        voucherType
          ? `SELECT "voucherNo", "voucherType", "voucherDate", "customerName" FROM busy_vouchers WHERE LOWER("voucherType") LIKE LOWER($1) ORDER BY "voucherDate" DESC LIMIT $2`
          : `SELECT "voucherNo", "voucherType", "voucherDate", "customerName" FROM busy_vouchers ORDER BY "voucherDate" DESC LIMIT $1`,
        ...(voucherType ? [`%${voucherType}%`, limit] : [limit])
      )
    ])

    let postedMap: Record<string, any> = {}
    if (postedSetting?.value) {
      try {
        postedMap = JSON.parse(postedSetting.value)
      } catch {}
    }

    const enriched = (busyVouchers as any[]).map((v) => ({
      voucherNo: v.voucherNo,
      voucherType: v.voucherType,
      voucherDate: v.voucherDate,
      customerName: v.customerName || null,
      postedToTally: Boolean(postedMap[v.voucherNo])
    }))

    return {
      vouchers: onlyUnposted ? enriched.filter((v) => !v.postedToTally) : enriched,
      recentQueueJobs: queueRows
    }
  }

  if (name === 'get_sync_health') {
    const [agentSetting, queueCounts] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: 'tally_sync_agent_status' } }),
      prisma.$queryRawUnsafe(`
        SELECT status, COUNT(*)::int AS count
        FROM tally_voucher_queue
        GROUP BY status
      `)
    ])

    let agentStatus: any = null
    if (agentSetting?.value) {
      try {
        agentStatus = JSON.parse(agentSetting.value)
      } catch {
        agentStatus = null
      }
    }

    const lastHb = agentStatus?.lastHeartbeat ? new Date(agentStatus.lastHeartbeat).getTime() : 0
    return {
      tallyAgent: agentStatus
        ? {
            tallyOnline: Boolean(agentStatus.tallyOnline),
            company: agentStatus.company || null,
            port: agentStatus.port || 9000,
            error: agentStatus.error || null,
            lastHeartbeat: agentStatus.lastHeartbeat || null,
            heartbeatAgeSeconds: lastHb ? Math.round((Date.now() - lastHb) / 1000) : null,
            isFresh: lastHb ? Date.now() - lastHb < 60000 : false
          }
        : null,
      tallyQueueCounts: queueCounts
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
            name: 'smflow-readonly-mcp',
            version: '1.1.0'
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
      return { ok: true, server: 'smflow-readonly-mcp', protocolVersion: PROTOCOL_VERSION }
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
