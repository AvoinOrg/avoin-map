import { useEffect, useRef } from 'react'
import { Box } from '#/common/style/theme'
import type { ComponentFixture } from '#/common/component-fixtures/types'
import { EnergySavedBuildingsFooterView } from 'applets/energy/components/savedBuildings/EnergySavedBuildingsFooter'
import { EnergyLoginStatus } from 'applets/energy/components/savedBuildings/EnergyLoginControls'

const FooterState = ({ state }: { state: string }) => {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (state === 'focused') root.current?.querySelector('button')?.focus()
  }, [state])
  const login =
    state === 'pending' || state === 'cancelled' || state === 'failed'
      ? state
      : 'idle'
  return (
    <Box ref={root}>
      <EnergySavedBuildingsFooterView
        status={
          login !== 'idle' || state === 'focused'
            ? 'unauthenticated'
            : (state as 'loading' | 'unauthenticated' | 'authenticated')
        }
        pending={state === 'pending'}
        onLogin={() => undefined}
      >
        {login !== 'idle' && (
          <EnergyLoginStatus
            attempt={{
              login,
              start: async () => undefined,
              cancel: () => undefined,
            }}
          />
        )}
      </EnergySavedBuildingsFooterView>
    </Box>
  )
}

export const energySavedBuildingsFooterFixture: ComponentFixture = {
  id: 'energy-saved-buildings-footer',
  label: 'Energy saved buildings footer',
  locale: 'en',
  description: 'Truthful session, login and collection footer controls.',
  sourceGlobs: [
    'src/applets/energy/components/savedBuildings/EnergySavedBuildingsFooter.tsx',
  ],
  wrapper: ({ children }) => (
    <Box sx={{ width: 320, maxWidth: '100%' }}>{children}</Box>
  ),
  states: [
    'loading',
    'unauthenticated',
    'authenticated',
    'pending',
    'cancelled',
    'failed',
    'focused',
  ].map((state) => ({
    id: state,
    label: state,
    description: state,
    render: () => <FooterState state={state} />,
  })),
}
