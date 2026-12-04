import React from 'react'
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import {
  type HelpOwnerController,
  HelpOwnerBridgeProvider,
  useHelpOwnerBridge,
  useHelpOwnerBridgeRegistration,
} from './HelpOwnerBridgeContext'

const Registration = () => {
  const [activeOwner, setActiveOwner] = React.useState<string | null>(null)
  const claim = React.useCallback<HelpOwnerController['claim']>((owner) => {
    setActiveOwner(owner)
    return true
  }, [])
  const release = React.useCallback<HelpOwnerController['release']>((owner) => {
    setActiveOwner((current) => (current === owner ? null : current))
  }, [])
  const registerCancellation = React.useCallback<
    HelpOwnerController['registerCancellation']
  >(() => {}, [])
  const controller = React.useMemo(
    () => ({ activeOwner, claim, release, registerCancellation }),
    [activeOwner, claim, registerCancellation, release]
  )
  useHelpOwnerBridgeRegistration(controller)
  return null
}

const ShellConsumer = () => {
  const bridge = useHelpOwnerBridge()
  return (
    <>
      <output>{bridge?.activeOwner ?? 'none'}</output>
      <button onClick={() => bridge?.claim('decade-from', true)}>Claim</button>
      <button onClick={() => bridge?.release('decade-from')}>Release</button>
    </>
  )
}

const Harness = ({ registered }: { registered: boolean }) => (
  <HelpOwnerBridgeProvider>
    {registered && <Registration />}
    <ShellConsumer />
  </HelpOwnerBridgeProvider>
)

it('lets a shell sibling claim and release the registered route owner', async () => {
  const view = render(<Harness registered />)
  fireEvent.click(screen.getByRole('button', { name: 'Claim' }))
  await screen.findByText('decade-from')

  fireEvent.click(screen.getByRole('button', { name: 'Release' }))
  await screen.findByText('none')

  view.rerender(<Harness registered={false} />)
  await waitFor(() => expect(screen.getByText('none')).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Claim' }))
  expect(screen.getByText('none')).toBeInTheDocument()
})
