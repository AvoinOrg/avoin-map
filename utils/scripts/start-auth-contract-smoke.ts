import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  symmetricDecodeJWT,
  symmetricEncodeJWT,
} from 'better-auth/crypto'

import {
  appendStartAuthSetCookieHeaders,
  getStartAccessToken,
  getStartAuthSession,
} from '../../src/runtime/auth/session'
import { getStartAuthEnv } from '../../src/runtime/auth/env'
import { createStartAuth, getStartAuth } from '../../src/runtime/auth/server'

type HeadersWithSetCookieList = Headers & {
  getSetCookie?: () => string[]
}

const AUTH_BASE_URL = 'http://127.0.0.1:39051'
const AUTH_SECRET = '12345678901234567890123456789012-smoke'
const AUTH_ZITADEL_REDIRECT_URI = `${AUTH_BASE_URL}/api/auth/callback/zitadel`
const ZITADEL_PROJECT_ID = 'synthetic-project-id'
const OIDC_SCOPES = [
  'openid',
  'email',
  'profile',
  'offline_access',
  'urn:zitadel:iam:org:project:roles',
  `urn:zitadel:iam:org:project:id:${ZITADEL_PROJECT_ID}:aud`,
]
const OIDC_SCOPE = OIDC_SCOPES.join(' ')

let mockIssuer = ''
const tokenRequestGrantTypes: string[] = []
const bindingBearers: (string | undefined)[] = []

const readRequestBody = async (request: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = []

    request.on('data', (chunk) => {
      chunks.push(Buffer.from(chunk))
    })
    request.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
    request.on('error', reject)
  })

const writeJson = ({
  body,
  response,
  status = 200,
}: {
  body: unknown
  response: import('node:http').ServerResponse
  status?: number
}) => {
  response.writeHead(status, {
    'content-type': 'application/json',
  })
  response.end(JSON.stringify(body))
}

const startMockOidcServer = async () =>
  new Promise<Server>((resolve, reject) => {
    const server = createServer(async (request, response) => {
      if (request.url === '/.well-known/openid-configuration') {
        writeJson({
          response,
          body: {
            issuer: mockIssuer,
            authorization_endpoint: `${mockIssuer}/authorize`,
            token_endpoint: `${mockIssuer}/token`,
            userinfo_endpoint: `${mockIssuer}/userinfo`,
            jwks_uri: `${mockIssuer}/jwks`,
            response_types_supported: ['code'],
            subject_types_supported: ['public'],
            id_token_signing_alg_values_supported: ['RS256'],
            scopes_supported: OIDC_SCOPES,
          },
        })
        return
      }

      if (request.url === '/token' && request.method === 'POST') {
        const tokenBody = new URLSearchParams(await readRequestBody(request))
        const grantType = tokenBody.get('grant_type') ?? ''
        tokenRequestGrantTypes.push(grantType)

        assert.equal(
          request.headers.authorization,
          `Basic ${Buffer.from('client-id:client-secret').toString('base64')}`
        )

        if (grantType === 'authorization_code') {
          assert.equal(tokenBody.get('code'), 'auth-code')
          assert.equal(tokenBody.get('redirect_uri'), AUTH_ZITADEL_REDIRECT_URI)
          assert.ok(tokenBody.get('code_verifier'))

          writeJson({
            response,
            body: {
              access_token: 'expired-access-token',
              expires_in: -60,
              refresh_token: 'initial-refresh-token',
              scope: OIDC_SCOPE,
              token_type: 'Bearer',
            },
          })
          return
        }

        if (grantType === 'refresh_token') {
          assert.equal(tokenBody.get('refresh_token'), 'initial-refresh-token')

          writeJson({
            response,
            body: {
              access_token: 'refreshed-access-token',
              expires_in: 3600,
              refresh_token: 'rotated-refresh-token',
              scope: OIDC_SCOPE,
              token_type: 'Bearer',
            },
          })
          return
        }

        writeJson({
          response,
          status: 400,
          body: {
            error: 'unsupported_grant_type',
          },
        })
        return
      }

      if (request.url === '/userinfo') {
        assert.equal(request.headers.authorization, 'Bearer expired-access-token')

        writeJson({
          response,
          body: {
            sub: 'zitadel-user-id',
            name: 'Ada Lovelace',
            email: 'ada@example.org',
            email_verified: true,
            picture: 'https://example.org/ada.png',
            preferred_username: 'ada@example.org',
            given_name: 'Ada',
            family_name: 'Lovelace',
          },
        })
        return
      }

      if (request.url === '/oidc/v1/userinfo') {
        const bearer = request.headers.authorization
        bindingBearers.push(bearer)
        assert.equal(request.headers.cookie, undefined)
        if (bearer === 'Bearer redirect-attempt') {
          response.writeHead(307, { Location: '/binding-redirect-target' })
          response.end()
        } else {
          writeJson({
            response,
            body: {
              sub:
                bearer === 'Bearer exact-outgoing-token'
                  ? 'zitadel-user-id'
                  : 'other-zitadel-subject',
            },
          })
        }
        return
      }
      if (request.url === '/binding-redirect-target')
        bindingBearers.push('redirect-followed')
      response.writeHead(404)
      response.end('not found')
    })

    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      mockIssuer = `http://127.0.0.1:${port}`
      resolve(server)
    })
  })

const getSetCookieHeaders = (headers: Headers) => {
  const setCookies = (headers as HeadersWithSetCookieList).getSetCookie?.()

  if (setCookies && setCookies.length > 0) {
    return setCookies
  }

  const fallback = headers.get('set-cookie')

  return fallback ? fallback.split(/,(?=\s*[^;,]+=)/) : []
}

const toCookieHeader = (setCookieHeaders: string[]) =>
  setCookieHeaders
    .map((setCookie) => setCookie.split(';')[0])
    .filter(Boolean)
    .join('; ')

const replaceCookieValue = ({
  cookieHeader,
  cookieName,
  cookieValue,
}: {
  cookieHeader: string
  cookieName: string
  cookieValue: string
}) =>
  cookieHeader
    .split('; ')
    .map((cookie) =>
      cookie.startsWith(`${cookieName}=`)
        ? `${cookieName}=${cookieValue}`
        : cookie
    )
    .join('; ')

const runSmoke = async () => {
  const server = await startMockOidcServer()

  try {
    process.env.BETTER_AUTH_SECRET = AUTH_SECRET
    process.env.BETTER_AUTH_URL = AUTH_BASE_URL
    process.env.BETTER_AUTH_TRUSTED_ORIGINS = AUTH_BASE_URL
    process.env.ZITADEL_ISSUER = mockIssuer
    process.env.ZITADEL_CLIENT_ID = 'client-id'
    process.env.ZITADEL_CLIENT_SECRET = 'client-secret'
    process.env.ZITADEL_PROJECT_ID = ZITADEL_PROJECT_ID
    process.env.ZITADEL_REDIRECT_URI = AUTH_ZITADEL_REDIRECT_URI

    const auth = getStartAuth()
    const signInResponse = await auth.handler(
      new Request(`${AUTH_BASE_URL}/api/auth/sign-in/oauth2`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          providerId: 'zitadel',
          callbackURL: `${AUTH_BASE_URL}/after-login`,
          disableRedirect: true,
        }),
      })
    )
    const signInBody = (await signInResponse.json()) as { url: string }
    const authorizationUrl = new URL(signInBody.url)
    const state = authorizationUrl.searchParams.get('state')

    assert.equal(signInResponse.status, 200)
    assert.equal(authorizationUrl.origin, mockIssuer)
    assert.equal(authorizationUrl.pathname, '/authorize')
    assert.equal(authorizationUrl.searchParams.get('scope'), OIDC_SCOPE)
    assert.equal(
      authorizationUrl.searchParams.get('code_challenge_method'),
      'S256'
    )
    assert.ok(state)

    const mismatchedIssuerSignInResponse = await auth.handler(
      new Request(`${AUTH_BASE_URL}/api/auth/sign-in/oauth2`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          providerId: 'zitadel',
          callbackURL: `${AUTH_BASE_URL}/after-login`,
          disableRedirect: true,
        }),
      })
    )
    const mismatchedIssuerSignInBody =
      (await mismatchedIssuerSignInResponse.json()) as { url: string }
    const mismatchedIssuerState = new URL(
      mismatchedIssuerSignInBody.url
    ).searchParams.get('state')

    assert.ok(mismatchedIssuerState)

    const mismatchedIssuerResponse = await auth.handler(
      new Request(
        `${AUTH_BASE_URL}/api/auth/oauth2/callback/zitadel?${new URLSearchParams(
          {
            code: 'auth-code',
            iss: `${mockIssuer}/unexpected`,
            state: mismatchedIssuerState,
          }
        )}`,
        {
          headers: {
            cookie: toCookieHeader(
              getSetCookieHeaders(mismatchedIssuerSignInResponse.headers)
            ),
          },
        }
      )
    )

    assert.equal(mismatchedIssuerResponse.status, 302)
    assert.equal(
      mismatchedIssuerResponse.headers.get('location'),
      `${AUTH_BASE_URL}/api/auth/error?error=issuer_mismatch`
    )
    assert.deepEqual(tokenRequestGrantTypes, [])

    const callbackResponse = await auth.handler(
      new Request(
        `${AUTH_BASE_URL}/api/auth/oauth2/callback/zitadel?${new URLSearchParams(
          {
            code: 'auth-code',
            state,
          }
        )}`,
        {
          headers: {
            cookie: toCookieHeader(getSetCookieHeaders(signInResponse.headers)),
          },
        }
      )
    )
    const callbackSetCookies = getSetCookieHeaders(callbackResponse.headers)
    const sessionCookieHeader = toCookieHeader(callbackSetCookies)

    assert.equal(callbackResponse.status, 302)
    assert.equal(
      callbackResponse.headers.get('location'),
      `${AUTH_BASE_URL}/after-login`
    )
    assert.match(sessionCookieHeader, /better-auth\.session_token=/)
    assert.match(sessionCookieHeader, /better-auth\.session_data=/)
    assert.match(sessionCookieHeader, /better-auth\.account_data=/)

    const sessionDataCookie = sessionCookieHeader
      .split('; ')
      .find((cookie) => cookie.startsWith('better-auth.session_data='))

    assert.ok(sessionDataCookie)

    const sessionData = await symmetricDecodeJWT<Record<string, unknown>>(
      sessionDataCookie.slice(sessionDataCookie.indexOf('=') + 1),
      AUTH_SECRET,
      'better-auth-session'
    )

    assert.equal(sessionData?.version, 'start-auth-v2')

    const previousGenerationCookie = await symmetricEncodeJWT(
      {
        ...sessionData,
        version: 'start-auth-v1',
      },
      AUTH_SECRET,
      'better-auth-session',
      3600
    )
    // Only cookies survive the fresh in-memory auth instance used after deploy.
    const postDeployAuth = createStartAuth(getStartAuthEnv())
    const verifyBinding = (token: string, cookie = sessionCookieHeader) =>
      postDeployAuth.handler(
        new Request(AUTH_BASE_URL + '/api/auth/verify-provider-binding', {
          method: 'POST',
          headers: {
            cookie,
            authorization: 'Bearer ' + token,
            origin: AUTH_BASE_URL,
            'content-type': 'application/json',
          },
          body: '{}',
        })
      )
    const verified = await verifyBinding('exact-outgoing-token')
    assert.equal(verified.status, 200)
    assert.equal(verified.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await verified.json(), {
      issuer: mockIssuer,
      subject: 'zitadel-user-id',
      session: [
        (sessionData?.session as { id?: string })?.id,
        (sessionData?.session as { userId?: string })?.userId,
        (sessionData?.user as { id?: string })?.id,
      ],
    })
    assert.equal((await verifyBinding('wrong-owner')).status, 409)
    assert.equal((await verifyBinding('redirect-attempt')).status, 503)
    assert.equal((await verifyBinding('unauthorized', '')).status, 401)
    assert.deepEqual(bindingBearers, [
      'Bearer exact-outgoing-token',
      'Bearer wrong-owner',
      'Bearer redirect-attempt',
    ])
    const previousGenerationResponse = await postDeployAuth.handler(
      new Request(`${AUTH_BASE_URL}/api/auth/get-session`, {
        headers: {
          cookie: replaceCookieValue({
            cookieHeader: sessionCookieHeader,
            cookieName: 'better-auth.session_data',
            cookieValue: previousGenerationCookie,
          }),
        },
      })
    )
    const clearedPreviousGenerationCookies = getSetCookieHeaders(
      previousGenerationResponse.headers
    ).join('\n')

    assert.equal(previousGenerationResponse.status, 200)
    assert.equal(await previousGenerationResponse.json(), null)
    assert.match(
      clearedPreviousGenerationCookies,
      /better-auth\.session_token=;.*Max-Age=0/i
    )
    assert.match(
      clearedPreviousGenerationCookies,
      /better-auth\.session_data=;.*Max-Age=0/i
    )
    assert.match(
      clearedPreviousGenerationCookies,
      /better-auth\.account_data=;.*Max-Age=0/i
    )

    // Exercise terminal expiry with real time and the production auth factory in
    // a fresh stateless instance. No shared clock, runtime TTL or provider changes.
    const terminalDeadline = Date.now() + 2500
    const terminalCookie = await symmetricEncodeJWT(
      {
        ...sessionData,
        session: {
          ...(sessionData?.session as Record<string, unknown>),
          expiresAt: new Date(terminalDeadline).toISOString(),
        },
      },
      AUTH_SECRET,
      'better-auth-session',
      Number(sessionData?.exp) - Math.floor(Date.now() / 1000)
    )
    const terminalHeaders = {
      cookie: replaceCookieValue({
        cookieHeader: sessionCookieHeader,
        cookieName: 'better-auth.session_data',
        cookieValue: terminalCookie,
      }),
    }
    const beforeExpiry = await postDeployAuth.handler(
      new Request(`${AUTH_BASE_URL}/api/auth/get-session`, {
        headers: terminalHeaders,
      })
    )
    const beforeExpirySession = await beforeExpiry.json()
    assert.equal(beforeExpiry.status, 200)
    assert.equal(
      new Date(beforeExpirySession.session.expiresAt).getTime(),
      terminalDeadline
    )
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, terminalDeadline - Date.now() + 150))
    )
    const afterExpiry = await postDeployAuth.handler(
      new Request(`${AUTH_BASE_URL}/api/auth/get-session`, {
        headers: terminalHeaders,
      })
    )
    assert.equal(afterExpiry.status, 200)
    assert.equal(await afterExpiry.json(), null)
    const expiredCookies = getSetCookieHeaders(afterExpiry.headers).join('\n')
    for (const name of ['session_token', 'session_data', 'account_data']) {
      assert.match(
        expiredCookies,
        new RegExp(`better-auth\\.${name}=;.*Max-Age=0`, 'i')
      )
    }
    console.log(
      'Real-clock server session expiry and credential cleanup passed'
    )

    const session = await getStartAuthSession({
      headers: {
        cookie: sessionCookieHeader,
      },
    })

    assert.ok(session)
    assert.deepEqual(
      {
        name: session.user.name,
        email: session.user.email,
        image: session.user.image,
        loginName: session.user.loginName,
      },
      {
        name: 'Ada Lovelace',
        email: 'ada@example.org',
        image: 'https://example.org/ada.png',
        loginName: 'ada@example.org',
      }
    )
    assert.equal(session.session.userId, session.user.id)

    const accessTokenResult = await getStartAccessToken({
      request: new Request(`${AUTH_BASE_URL}/api/proxy-target`, {
        headers: {
          cookie: sessionCookieHeader,
        },
      }),
    })

    if (!accessTokenResult.ok) {
      throw new Error(`Expected access token, got ${accessTokenResult.error}`)
    }

    assert.equal(accessTokenResult.accessToken, 'refreshed-access-token')
    assert.deepEqual(accessTokenResult.scopes, OIDC_SCOPES)
    assert.deepEqual(tokenRequestGrantTypes, [
      'authorization_code',
      'refresh_token',
    ])
    assert.match(
      accessTokenResult.responseHeaders.get('set-cookie') ?? '',
      /better-auth\.account_data=/
    )

    const forwardedHeaders = appendStartAuthSetCookieHeaders({
      target: new Headers(),
      source: accessTokenResult.responseHeaders,
    })

    assert.match(
      forwardedHeaders.get('set-cookie') ?? '',
      /better-auth\.account_data=/
    )

    const signOutResponse = await auth.handler(
      new Request(`${AUTH_BASE_URL}/api/auth/sign-out`, {
        method: 'POST',
        headers: {
          cookie: sessionCookieHeader,
          origin: AUTH_BASE_URL,
        },
      })
    )

    assert.equal(signOutResponse.status, 200)
    assert.deepEqual(await signOutResponse.json(), { success: true })
    assert.match(
      signOutResponse.headers.get('set-cookie') ?? '',
      /better-auth\.session_token=/
    )

    const signedOutSession = await getStartAuthSession({
      headers: {
        cookie: toCookieHeader(getSetCookieHeaders(signOutResponse.headers)),
      },
    })

    assert.equal(signedOutSession, null)

    console.log(
      'Start Better Auth scopes, outgoing bearer binding, session migration, refresh, and logout contract smoke passed'
    )
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error)
          return
        }

        resolve()
      })
    })
  }
}

void runSmoke().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
