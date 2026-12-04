import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type MapControlAnchorId = 'map' | 'overlay-layers' | 'sidebar-toggle'

type MapControlAnchors = {
  enabled: boolean
  elements: Partial<Record<MapControlAnchorId, HTMLElement>>
  register: (id: MapControlAnchorId, element: HTMLElement | null) => void
  setEnabled: (enabled: boolean) => void
}

const Context = createContext<MapControlAnchors | null>(null)

export const MapControlAnchorProvider = ({
  children,
}: {
  children: ReactNode
}) => {
  const [enabled, setEnabledState] = useState(false)
  const [elements, setElements] = useState<MapControlAnchors['elements']>({})
  const register = useCallback<MapControlAnchors['register']>((id, element) => {
    setElements((previous) => {
      if ((previous[id] ?? null) === element) return previous
      const next = { ...previous }
      if (element) next[id] = element
      else delete next[id]
      return next
    })
  }, [])
  const setEnabled = useCallback((nextEnabled: boolean) => {
    setEnabledState(nextEnabled)
    if (!nextEnabled) setElements({})
  }, [])
  const value = useMemo(
    () => ({ enabled, elements, register, setEnabled }),
    [enabled, elements, register, setEnabled]
  )

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export const useMapControlHelpRegistration = () => {
  const setEnabled = useContext(Context)?.setEnabled
  useEffect(() => {
    setEnabled?.(true)
    return () => setEnabled?.(false)
  }, [setEnabled])
}

export const useMapControlHelpEnabled = () =>
  useContext(Context)?.enabled ?? false

export const useMapControlAnchors = () => {
  const context = useContext(Context)
  return context?.enabled ? context.elements : {}
}

export const useMapControlAnchorRef = (id: MapControlAnchorId) => {
  const context = useContext(Context)
  const enabled = context?.enabled ?? false
  const register = context?.register
  return useCallback(
    (element: HTMLElement | null) => register?.(id, enabled ? element : null),
    [enabled, id, register]
  )
}
