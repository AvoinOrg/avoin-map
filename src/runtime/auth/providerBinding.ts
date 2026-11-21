import { createAuthEndpoint, getSessionFromCtx } from 'better-auth/api'
import { getAccountCookie } from 'better-auth/cookies'
import { START_AUTH_PROVIDER_ID } from './types'

export const providerBinding = (issuer: string) => ({
  id: 'provider-binding',
  endpoints: {
    verifyProviderBinding: createAuthEndpoint(
      '/verify-provider-binding',
      { method: 'POST', requireHeaders: true },
      async (ctx) => {
        const headers = { 'Cache-Control': 'no-store' }
        const reply = (status: number) =>
          new Response(null, { status, headers })
        const bearer = ctx.headers?.get('Authorization')
        if (
          !bearer ||
          bearer.length > 16_384 ||
          !/^Bearer [A-Za-z0-9._~+/-]+=*$/.test(bearer)
        )
          return reply(400)
        try {
          const session = await getSessionFromCtx(ctx)
          if (
            !session ||
            new Date(session.session.expiresAt).getTime() <= Date.now()
          )
            return reply(401)
          const userId = session.user.id
          const account = await getAccountCookie(ctx)
          const linked = [
            ...(await ctx.context.internalAdapter.findAccounts(userId)),
            ...(account ? [account] : []),
          ].filter(
            (candidate) =>
              candidate.userId === userId &&
              candidate.providerId === START_AUTH_PROVIDER_ID
          )
          const subjects = new Set(linked.map(({ accountId }) => accountId))
          const [subject] = subjects
          if (subjects.size !== 1 || !subject) return reply(409)
          const response = await fetch(`${issuer}/oidc/v1/userinfo`, {
            headers: { Authorization: bearer, Accept: 'application/json' },
            cache: 'no-store',
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.timeout(10_000),
          })
          if (response.status === 401) return reply(403)
          if (!response.ok) return reply(503)
          const identity = await response.json()
          if (identity?.sub !== subject) return reply(409)
          return Response.json(
            {
              issuer,
              subject,
              session: [session.session.id, session.session.userId, userId],
            },
            { headers }
          )
        } catch {
          return reply(503)
        }
      }
    ),
  },
})
