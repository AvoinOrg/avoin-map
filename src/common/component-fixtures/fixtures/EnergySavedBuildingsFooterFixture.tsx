import { useEffect, useRef } from 'react'
import { Box } from '#/common/style/theme'
import type { ComponentFixture } from '#/common/component-fixtures/types'
import { EnergySavedBuildingsFooterView } from 'applets/energy/components/savedBuildings/EnergySavedBuildingsFooter'

const FooterState = ({ state }: { state: string }) => {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (state === 'focused')
      root.current?.querySelector<HTMLElement>('[role="button"]')?.focus()
  }, [state])
  return (
    <Box ref={root}>
      <EnergySavedBuildingsFooterView
        status={
          state === 'focused'
            ? 'unauthenticated'
            : (state as 'loading' | 'unauthenticated' | 'authenticated')
        }
      />
    </Box>
  )
}

export const energySavedBuildingsFooterFixture: ComponentFixture = {
  id: 'energy-saved-buildings-footer',
  label: 'Energy saved buildings footer',
  locale: 'en',
  description: 'Disabled edit action and signed-in collection link.',
  sourceGlobs: [
    'src/applets/energy/components/savedBuildings/EnergySavedBuildingsFooter.tsx',
  ],
  wrapper: ({ children }) => (
    <Box sx={{ width: 320, maxWidth: '100%' }}>{children}</Box>
  ),
  states: ['loading', 'unauthenticated', 'authenticated', 'focused'].map(
    (state) => ({
      id: state,
      label: state,
      description: state,
      render: () => <FooterState state={state} />,
    })
  ),
}
