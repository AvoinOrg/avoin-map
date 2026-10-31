import { useState, type ReactNode } from 'react'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import {
  freshRenovationState,
  RenovationStateContext,
} from './useRenovationController'

// Memory-only selections survive editor routes. No inputs/results are cached.
// Clear selections on owner changes, including while Home is unmounted,
// without remounting the area runtime or unrelated route children.
export const RenovationStateProvider = ({
  children,
}: {
  children: ReactNode
}) => {
  const { scope, origin, status } = useSavedBuildings()
  const identity = JSON.stringify([scope?.identity, origin, status])
  const [previousIdentity, setPreviousIdentity] = useState(identity)
  const [state, setState] = useState(() => freshRenovationState(''))
  if (previousIdentity !== identity) {
    // Re-render this provider before descendants can read the prior scope.
    setPreviousIdentity(identity)
    setState(freshRenovationState(''))
  }
  return (
    <RenovationStateContext.Provider value={[state, setState]}>
      {children}
    </RenovationStateContext.Provider>
  )
}
