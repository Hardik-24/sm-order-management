import { defineEventHandler, getMethod, getQuery, readBody, sendRedirect, setResponseHeader, setResponseStatus } from 'h3'
import { prisma } from '~~/server/utils/prisma'
import { verifyPassword } from '~~/server/utils/auth'
import { constantTimeEquals, getOAuthConfig, signOAuthPayload } from '~~/server/utils/mcpOAuth'

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isAllowedRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri)
    return u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === 'localhost')
  } catch {
    return false
  }
}

function renderAuthPage(params: {
  clientId: string
  redirectUri: string
  state: string
  scope: string
  codeChallenge: string
  codeChallengeMethod: string
  error?: string
}) {
  const errHtml = params.error
    ? `<div style="background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;">${escapeHtml(params.error)}</div>`
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Authorize SM Flow Orders MCP</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f4f5f7;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px;">
  <div style="width:100%;max-width:400px;background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:24px;box-shadow:0 8px 24px rgba(0,0,0,0.06);">
    <div style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#1b3b5f;margin-bottom:6px;">SM Flow OMS</div>
    <h1 style="margin:0 0 8px;font-size:20px;color:#111827;">Authorize Gemini Access</h1>
    <p style="margin:0 0 16px;font-size:13px;color:#4b5563;line-height:1.45;">
      Sign in with your <strong>SM Flow Admin</strong> account to grant read-only access to order counts, order status, and item quantities (no pricing or contact details).
    </p>
    ${errHtml}
    <form method="POST" action="/api/mcp/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(params.state)}" />
      <input type="hidden" name="scope" value="${escapeHtml(params.scope)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(params.codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(params.codeChallengeMethod)}" />
      <div style="margin-bottom:12px;">
        <label style="display:block;font-size:12px;font-weight:600;color:#374151;margin-bottom:4px;">Admin Email</label>
        <input name="email" type="email" required autocomplete="username" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #d1d5db;border-radius:8px;font-size:14px;" />
      </div>
      <div style="margin-bottom:16px;">
        <label style="display:block;font-size:12px;font-weight:600;color:#374151;margin-bottom:4px;">Password</label>
        <input name="password" type="password" required autocomplete="current-password" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #d1d5db;border-radius:8px;font-size:14px;" />
      </div>
      <button type="submit" style="width:100%;padding:11px 14px;background:#1b3b5f;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;">
        Approve &amp; Connect
      </button>
    </form>
  </div>
</body>
</html>`
}

export default defineEventHandler(async (event) => {
  const { clientId: expectedClientId, clientSecret } = getOAuthConfig()
  if (!expectedClientId || !clientSecret) {
    setResponseStatus(event, 503)
    return { error: 'OAuth is not configured: set MCP_OAUTH_CLIENT_ID and MCP_OAUTH_CLIENT_SECRET.' }
  }

  const method = getMethod(event)

  if (method === 'GET') {
    const q = getQuery(event)
    const clientId = String(q.client_id || '').trim()
    const redirectUri = String(q.redirect_uri || '').trim()
    const state = String(q.state || '')
    const scope = String(q.scope || 'orders:read')
    const codeChallenge = String(q.code_challenge || '')
    const codeChallengeMethod = String(q.code_challenge_method || 'S256')

    if (!clientId || !constantTimeEquals(clientId, expectedClientId)) {
      setResponseStatus(event, 400)
      return { error: 'Invalid client_id' }
    }
    if (!redirectUri || !isAllowedRedirectUri(redirectUri)) {
      setResponseStatus(event, 400)
      return { error: 'Invalid redirect_uri' }
    }

    setResponseHeader(event, 'Content-Type', 'text/html; charset=utf-8')
    return renderAuthPage({
      clientId,
      redirectUri,
      state,
      scope,
      codeChallenge,
      codeChallengeMethod
    })
  }

  if (method === 'POST') {
    const body = (await readBody(event)) || {}
    const clientId = String(body.client_id || '').trim()
    const redirectUri = String(body.redirect_uri || '').trim()
    const state = String(body.state || '')
    const scope = String(body.scope || 'orders:read')
    const codeChallenge = String(body.code_challenge || '')
    const codeChallengeMethod = String(body.code_challenge_method || 'S256')
    const email = String(body.email || '').trim().toLowerCase()
    const password = String(body.password || '')

    if (!clientId || !constantTimeEquals(clientId, expectedClientId) || !isAllowedRedirectUri(redirectUri)) {
      setResponseStatus(event, 400)
      return { error: 'Invalid OAuth request' }
    }

    const user = email
      ? await prisma.user.findUnique({
          where: { email },
          select: { id: true, email: true, role: true, isActive: true, password: true }
        })
      : null

    const validAdmin =
      user &&
      user.isActive &&
      user.role === 'ADMIN' &&
      user.password &&
      (await verifyPassword(password, user.password))

    if (!validAdmin) {
      setResponseStatus(event, 401)
      setResponseHeader(event, 'Content-Type', 'text/html; charset=utf-8')
      return renderAuthPage({
        clientId,
        redirectUri,
        state,
        scope,
        codeChallenge,
        codeChallengeMethod,
        error: 'Invalid SM Flow Admin email or password.'
      })
    }

    const code = signOAuthPayload({
      typ: 'code',
      sub: user.email,
      clientId,
      scope,
      redirectUri,
      codeChallenge: codeChallenge || undefined,
      codeChallengeMethod: codeChallenge ? codeChallengeMethod : undefined,
      exp: Date.now() + 5 * 60 * 1000
    })

    const target = new URL(redirectUri)
    target.searchParams.set('code', code)
    if (state) target.searchParams.set('state', state)

    return sendRedirect(event, target.toString(), 302)
  }

  setResponseStatus(event, 405)
  return { error: 'Method Not Allowed' }
})
