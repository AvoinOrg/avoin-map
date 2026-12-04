import React from 'react'
import '@testing-library/jest-dom'
import { render, screen, waitFor } from '@testing-library/react'

import {
  MapControlAnchorProvider,
  useMapControlAnchorRef,
  useMapControlAnchors,
  useMapControlHelpEnabled,
  useMapControlHelpRegistration,
} from './MapControlAnchorContext'

const Registration = () => {
  useMapControlHelpRegistration()
  return null
}

const Controls = () => {
  const ref = useMapControlAnchorRef('overlay-layers')
  return <button ref={ref}>Layers</button>
}

const Readback = () => {
  const enabled = useMapControlHelpEnabled()
  const anchors = useMapControlAnchors()
  return (
    <output>
      {enabled ? 'enabled' : 'disabled'}:
      {anchors['overlay-layers'] ? 'registered' : 'empty'}
    </output>
  )
}

const Harness = ({ registered }: { registered: boolean }) => (
  <MapControlAnchorProvider>
    {registered && <Registration />}
    <Controls />
    <Readback />
  </MapControlAnchorProvider>
)

it('collects shared control anchors only while Energy home opts in', async () => {
  const view = render(<Harness registered={false} />)
  expect(screen.getByText('disabled:empty')).toBeInTheDocument()

  view.rerender(<Harness registered />)
  await screen.findByText('enabled:registered')

  view.rerender(<Harness registered={false} />)
  await waitFor(() =>
    expect(screen.getByText('disabled:empty')).toBeInTheDocument()
  )
})
