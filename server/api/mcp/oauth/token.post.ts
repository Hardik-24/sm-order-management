import { defineEventHandler, getHeader, readBody, setResponseHeader, setResponseStatus } from 'h3'
import { constantTimeEquals, getOAuthConfig, signOAuthPayload, verifyOAuthToken, verifyPkce } from '~~/server/utils/mcpOAuth'

function extractClientCredentials(event: any, body: Record<string, any>): { clientId: string; clientSecret: string } {
  const auth = (getHeader(event, 'authorization') || '').trim()
  if (auth.toLowerCase().startsWith('basic ')) {
    try {
      const decoded = Buffer.from(auth.slice(6).trim(), 'base64').toString('utf8')
      const idx = decoded.indexOf(':')
      if (idx !== -1) {
        return {
          clientId: decodeURIComponent(decoded.slice(0, idx)),
          clientSecret: decodeURIComponent(decoded.slice(idx + 1))
        }
      }
    } catch {}
  }

  return {
    clientId: String(body?.client_id || '').trim(),
    clientSecret: String(body?.client_secret || '').trim()
  }
}

export default defineEventHandler(async (event) => {
  const { clientId: expectedId, clientSecret: expectedSecret } = getOAuthConfig()
  if (!expectedId || !expectedSecret) {
    setResponseStatus(event, 503)
    return { error: 'server_error', error_description: 'OAuth is not configured.' }
  }

  const body = (await readBody(event)) || {}
  const { clientId, clientSecret } = extractClientCredentials(event, body)

  if (
    !clientId ||
    !clientSecret ||
    !constantTimeEquals(clientId, expectedId) ||
    !constantTimeEquals(clientSecret, expectedSecret)
  ) {
    setResponseStatus(event, 401)
    return { error: 'invalid_client', error_description: 'Invalid client credentials.' }
  }

  const grantType = String(body.grant_type || '').trim()
  setResponseHeader(event, 'Cache-Control', 'no-store')
  setResponseHeader(event, 'Pragma', 'no-cache')

  if (grantType === 'authorization_code') {
    const code = String(body.code || '').trim()
    const redirectUri = String(body.redirect_uri || '').trim()
    const codeVerifier = String(body.code_verifier || '').trim()

    const payload = verifyOAuthToken(code, 'code')
    if (!payload) {
      setResponseStatus(event, 400)
      return { error: 'invalid_grant', error_description: 'Authorization code is invalid or expired.' }
    }

    if (payload.redirectUri && redirectUri && payload.redirectUri !== redirectUri) {
      setResponseStatus(event, 400)
      return { error: 'invalid_grant', error_description: 'redirect_uri mismatch.' }
    }

    if (!verifyPkce(codeVerifier, payload.codeChallenge, payload.codeChallengeMethod)) {
      setResponseStatus(event, 400)
      return { error: 'invalid_grant', error_description: 'Invalid PKCE code_verifier.' }
    }

    const accessToken = signOAuthPayload({
      typ: 'access',
      sub: payload.sub,
      clientId,
      scope: payload.scope || 'orders:read',
      exp: Date.now() + 3600 * 1000
    })

    const refreshToken = signOAuthPayload({
      typ: 'refresh',
      sub: payload.sub,
      clientId,
      scope: payload.scope || 'orders:read',
      exp: Date.now() + 30 * 24 * 3600 * 1000
    })

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: refreshToken,
      scope: payload.scope || 'orders:read'
    }
  }

  if (grantType === 'refresh_token') {
    const refresh = String(body.refresh_token || '').trim()
    const payload = verifyOAuthToken(refresh, 'refresh')
    if (!payload) {
      setResponseStatus(event, 400)
      return { error: 'invalid_grant', error_description: 'Refresh token is invalid or expired.' }
    }

    const accessToken = signOAuthPayload({
      typ: 'access',
      sub: payload.sub,
      clientId,
      scope: payload.scope || 'orders:read',
      exp: Date.now() + 3600 * 1000
    })

    const nextRefreshToken = signOAuthPayload({
      typ: 'refresh',
      sub: payload.sub,
      clientId,
      scope: payload.scope || 'orders:read',
      exp: Date.now() + 30 * 24 * 3600 * 1000
    })

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: nextRefreshToken,
      scope: payload.scope || 'orders:read'
    }
  }

  setResponseStatus(event, 400)
  return { error: 'unsupported_grant_type', error_description: 'Use authorization_code or refresh_token.' }
})
