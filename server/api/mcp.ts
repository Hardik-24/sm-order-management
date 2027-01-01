import { defineEventHandler, getHeader, getMethod, getQuery, readBody, setResponseHeader, setResponseStatus } from 'h3'
import { timingSafeEqual } from 'node:crypto'
import { prisma } from '~~/server/utils/prisma'

const PROTOCOL_VERSION = '2025-03-26'
const MAX_ROWS = 100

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

function validateReadOnlySql(rawSql: string): { ok: true; sql: string } | { ok: false; error: string } {
  if (!rawSql || typeof rawSql !== 'string') {
    return { ok: false, error: 'sql must be a non-empty string.' }
  }

  // Strip trailing semicolons and leading whitespace
  const cleaned = rawSql.trim().replace(/;+\s*$/, '').trim()
  if (!cleaned) {
    return { ok: false, error: 'sql must not be empty.' }
  }

  // Reject multiple statements
  if (cleaned.includes(';')) {
    return { ok: false, error: 'Only a single SQL statement is allowed.' }
  }

  // Strip string literals & comments for keyword safety check
  const stripped = cleaned
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''")
    .trim()

  if (!/^(select|with)\b/i.test(stripped)) {
    return { ok: false, error: 'Only SELECT or WITH (CTE) read-only queries are allowed.' }
  }

  const forbidden = /\b(insert|update|delete|drop|alter|truncate|create|grant|revoke|copy|call|do|execute|vacuum|analyze|reindex|cluster|lock|set\s+role|reset\s+role)\b/i
  if (forbidden.test(stripped)) {
    return { ok: false, error: 'Write, DDL, or privileged SQL keywords are blocked.' }
  }

  // Enforce a hard row cap to protect egress and memory
  const boundedSql = `SELECT * FROM (${cleaned}) AS _mcp_sub LIMIT ${MAX_ROWS}`
  return { ok: true, sql: boundedSql }
}

async function runReadOnlySql(sql: string) {
  const validated = validateReadOnlySql(sql)
  if (!validated.ok) {
    throw new Error(validated.error)
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET TRANSACTION READ ONLY`)
    await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000'`)
    return tx.$queryRawUnsafe(validated.sql)
  })
}

const TOOLS = [
  {
    name: 'get_schema_overview',
    description:
      'List all public PostgreSQL tables and their columns/types in SM Flow (OMS, Busy, Tally). Call this first before writing SQL.',
    inputSchema: {
      type: 'object',
      properties: {
        tableFilter: {
          type: 'string',
          description: 'Optional substring to filter table names (e.g. "order", "busy", "tally").'
        }
      }
    }
  },
  {
    name: 'query_readonly_sql',
    description:
      'Execute a strictly read-only PostgreSQL SELECT/WITH query against SM Flow (OMS, Busy, Tally) with a 5s timeout and 100-row limit.',
    inputSchema: {
      type: 'object',
      properties: {
        sql: {
          type: 'string',
          description: 'A single PostgreSQL SELECT or WITH query.'
        }
      },
      required: ['sql']
    }
  },
  {
    name: 'get_orders_summary',
    description:
      'Fetch a clean summary of recent OMS orders or batches with customer, totals, and packing/billing/delivery status.',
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
      'Compare recent Busy vouchers against Tally posted status and the Tally voucher queue (PENDING/FAILED/SUCCESS).',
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
      'Check Sync Agent & Tally connection status (tally_sync_agent_status), Busy sync status, and Tally voucher queue counts.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  }
]

async function executeTool(name: string, args: Record<string, any> = {}) {
  if (name === 'get_schema_overview') {
    const filter = typeof args.tableFilter === 'string' ? args.tableFilter.trim().toLowerCase() : ''

    const groupedRows = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET TRANSACTION READ ONLY`)
      await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000'`)
      return tx.$queryRawUnsafe(`
        SELECT table_name, string_agg(column_name || ' (' || data_type || ')', ', ' ORDER BY ordinal_position) AS columns
        FROM information_schema.columns
        WHERE table_schema = 'public'
        GROUP BY table_name
        ORDER BY table_name
      `)
    }) as Array<{ table_name: string; columns: string }>

    const filtered = filter
      ? groupedRows.filter((r) => r.table_name.toLowerCase().includes(filter))
      : groupedRows

    return { tableCount: filtered.length, tables: filtered }
  }

  if (name === 'query_readonly_sql') {
    const rows = await runReadOnlySql(args.sql)
    return { rowCount: Array.isArray(rows) ? rows.length : 0, maxRowsCap: MAX_ROWS, rows }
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
        id: true,
        orderNumber: true,
        parentOrderId: true,
        batchNumber: true,
        isBatchOnHold: true,
        isApproved: true,
        totalAmount: true,
        createdAt: true,
        customer: { select: { name: true, customerCode: true } },
        packingStatus: { select: { status: true } },
        billingStatus: { select: { status: true, invoiceNumber: true } },
        deliveryStatus: { select: { status: true, ackReceived: true } }
      }
    })
    return { count: orders.length, orders }
  }

  if (name === 'get_busy_tally_reconciliation') {
    const limit = Math.min(Math.max(Number(args.limit) || 25, 1), 50)
    const voucherType = typeof args.voucherType === 'string' ? args.voucherType.trim() : ''
    const onlyUnposted = Boolean(args.onlyUnposted)

    const [postedSetting, queueRows, busyVouchers] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: 'BUSY_TALLY_POSTED_VOUCHERS' } }),
      prisma.$queryRawUnsafe(`
        SELECT id, voucher_no AS "voucherNo", voucher_type AS "voucherType", status, error_message AS "errorMessage", updated_at AS "updatedAt"
        FROM tally_voucher_queue
        ORDER BY updated_at DESC
        LIMIT 30
      `),
      prisma.$queryRawUnsafe(
        voucherType
          ? `SELECT id, "voucherNo", "voucherType", "voucherDate", "customerName", "totalAmount" FROM busy_vouchers WHERE LOWER("voucherType") LIKE LOWER($1) ORDER BY "voucherDate" DESC LIMIT $2`
          : `SELECT id, "voucherNo", "voucherType", "voucherDate", "customerName", "totalAmount" FROM busy_vouchers ORDER BY "voucherDate" DESC LIMIT $1`,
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
      ...v,
      postedToTally: Boolean(postedMap[v.voucherNo]),
      tallyInfo: postedMap[v.voucherNo] || null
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
        agentStatus = agentSetting.value
      }
    }

    const lastHb = agentStatus?.lastHeartbeat ? new Date(agentStatus.lastHeartbeat).getTime() : 0
    return {
      tallyAgent: agentStatus
        ? {
            ...agentStatus,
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

  // Notifications have no id and require no JSON-RPC response body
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
            version: '1.0.0'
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

  // Allow CORS preflight if a web MCP inspector tests the endpoint
  if (method === 'OPTIONS') {
    setResponseStatus(event, 204)
    return ''
  }

  const auth = isAuthorized(event)
  if (!auth.ok) {
    setResponseStatus(event, auth.status)
    return { error: auth.message }
  }

  // Stateless StreamableHTTP server: GET returns 405 unless health probe requested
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
