import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export interface SignedTokenPayload {
  typ: 'code' | 'access' | 'refresh'
  sub: string
  clientId: string
  scope: string
  redirectUri?: string
  codeChallenge?: string
  codeChallengeMethod?: string
  exp: number
}

export function getOAuthConfig() {
  return {
    clientId: (process.env.MCP_OAUTH_CLIENT_ID || '').trim(),
    clientSecret: (process.env.MCP_OAUTH_CLIENT_SECRET || '').trim()
  }
}

export function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function getSigningKey(): string {
  const { clientSecret } = getOAuthConfig()
  if (!clientSecret) {
    throw new Error('MCP_OAUTH_CLIENT_SECRET is not configured')
  }
  return clientSecret
}

export function signOAuthPayload(payload: SignedTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = createHmac('sha256', getSigningKey()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifyOAuthToken(
  token: string,
  expectedType: SignedTokenPayload['typ']
): SignedTokenPayload | null {
  const { clientId, clientSecret } = getOAuthConfig()
  if (!clientId || !clientSecret || !token) return null

  const parts = token.split('.')
  if (parts.length !== 2) return null

  const [encoded, sig] = parts
  const expectedSig = createHmac('sha256', clientSecret).update(encoded).digest('base64url')
  if (!constantTimeEquals(sig, expectedSig)) return null

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedTokenPayload
    if (payload.typ !== expectedType) return null
    if (payload.clientId !== clientId) return null
    if (!payload.exp || Date.now() > payload.exp) return null
    return payload
  } catch {
    return null
  }
}

export function verifyPkce(
  codeVerifier: string,
  codeChallenge?: string,
  method?: string
): boolean {
  if (!codeChallenge) return true
  if (!codeVerifier) return false
  const m = (method || 'plain').toUpperCase()
  if (m === 'S256') {
    const computed = createHash('sha256').update(codeVerifier, 'ascii').digest('base64url')
    return constantTimeEquals(computed, codeChallenge)
  }
  if (m === 'PLAIN') {
    return constantTimeEquals(codeVerifier, codeChallenge)
  }
  return false
}
