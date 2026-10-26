import {
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

type AccountAnchors = {
  elements: readonly HTMLButtonElement[]
  register: (id: string, element: HTMLButtonElement | null) => void
}
const NO_ANCHORS: readonly HTMLButtonElement[] = []
const Context = createContext<AccountAnchors | null>(null)

// Applet-neutral registration of actual account controls; no journey ownership.
export const AccountAnchorProvider = ({
  children,
}: {
  children: ReactNode
}) => {
  const [entries, setEntries] = useState<Record<string, HTMLButtonElement>>({})
  const register = useCallback(
    (id: string, element: HTMLButtonElement | null) => {
      setEntries((previous) => {
        if ((previous[id] ?? null) === element) return previous
        const next = { ...previous }
        if (element) next[id] = element
        else delete next[id]
        return next
      })
    },
    []
  )
  const value = useMemo(
    () => ({ elements: Object.values(entries), register }),
    [entries, register]
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export const useAccountAnchors = () =>
  useContext(Context)?.elements ?? NO_ANCHORS
export const useAccountAnchorRef = () => {
  const register = useContext(Context)?.register
  const id = useId()
  return useCallback(
    (element: HTMLButtonElement | null) => {
      register?.(id, element)
    },
    [register, id]
  )
}
