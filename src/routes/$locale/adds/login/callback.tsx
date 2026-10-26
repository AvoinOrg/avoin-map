import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'

import { resolveLoginCallbackAction } from '#/common/utils/auth'
import { useAuthSession } from '#/common/auth'

const LoginCallbackRoute = () => {
  const { status } = useAuthSession()

  useEffect(() => {
    if (typeof window === 'undefined') return
    const action = resolveLoginCallbackAction({
      search: window.location.search,
      status,
      hasOpener: !!window.opener,
    })
    if (action.type === 'return') window.location.replace(action.destination)
    else if (action.type === 'close') window.close()
  }, [status])

  return null
}

export const Route = createFileRoute('/$locale/adds/login/callback')({
  component: LoginCallbackRoute,
})
