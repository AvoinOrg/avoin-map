import { useEffect, useRef } from 'react'
import { Box } from '#/common/style/theme'
import { FieldStatus } from '#/components/common/FieldStatus'
import { getComponentFixtureMetadata } from '../metadata'
import type { ComponentFixture } from '../types'
const Example = ({ state }: { state: string }) => {
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    if (state === 'help-open') root.current?.querySelector('button')?.click()
  }, [state])
  const status =
    state === 'help-open'
      ? 'missing'
      : (state as 'source' | 'personal' | 'unknown' | 'missing' | 'invalid')
  return (
    <Box
      ref={root}
      sx={{
        width: 272,
        minHeight: 260,
        pt: 6,
        display: 'flex',
        alignItems: 'start',
        gap: 2,
      }}
    >
      <span>Field status: {status}</span>
      <FieldStatus
        status={status}
        label={`Fixture field: ${status}`}
        help="We could not find this information. Please fill it in."
      />
    </Box>
  )
}
const metadata = getComponentFixtureMetadata('field-status')!
export const fieldStatusFixture: ComponentFixture = {
  ...metadata,
  states: metadata.states.map((state) => ({
    ...state,
    render: () => <Example state={state.id} />,
  })),
}
