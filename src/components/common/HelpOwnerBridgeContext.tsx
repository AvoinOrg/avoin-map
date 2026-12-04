import React from 'react'

export type HelpOwnerController = {
  activeOwner: string | null
  claim: (owner: string, explicit: boolean) => boolean
  release: (owner: string) => void
  registerCancellation: (
    owner: string,
    cancellation: (() => void) | null
  ) => void
}

type Registration = {
  key: symbol
  controller: HelpOwnerController
}

type ContextValue = {
  registration: Registration | null
  setRegistration: React.Dispatch<React.SetStateAction<Registration | null>>
}

const Context = React.createContext<ContextValue | null>(null)

export const HelpOwnerBridgeProvider = ({
  children,
}: {
  children: React.ReactNode
}) => {
  const [registration, setRegistration] = React.useState<Registration | null>(
    null
  )
  const value = React.useMemo(
    () => ({ registration, setRegistration }),
    [registration]
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export const useHelpOwnerBridgeRegistration = (
  controller: HelpOwnerController
) => {
  const setRegistration = React.useContext(Context)?.setRegistration
  const key = React.useRef(Symbol('help-owner')).current
  React.useEffect(() => {
    setRegistration?.({ key, controller })
    return () =>
      setRegistration?.((current) => (current?.key === key ? null : current))
  }, [controller, key, setRegistration])
}

export const useHelpOwnerBridge = () =>
  React.useContext(Context)?.registration?.controller ?? null
