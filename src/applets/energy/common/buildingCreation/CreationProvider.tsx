import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useSavedBuildings } from '../savedBuildings/SavedBuildingsProvider'
import type { SavedBuildingsScope } from '../savedBuildings/lifecycle'
import { CreationController, createPreview, sectionStatus } from './controller'
import type { SectionId } from './fields'

const controllers = new WeakMap<
  SavedBuildingsScope,
  Map<string, CreationController>
>()
const Context = createContext<CreationController | null>(null)
export const CreationProvider = ({ children }: { children: ReactNode }) => {
  const { scope, origin } = useSavedBuildings()
  const controller = useMemo(() => {
    if (!scope || !origin || typeof window === 'undefined') return null
    let origins = controllers.get(scope)
    if (!origins) {
      origins = new Map()
      controllers.set(scope, origins)
    }
    let entry = origins.get(origin)
    if (!entry) {
      entry = new CreationController(scope, origin)
      origins.set(origin, entry)
    }
    return entry
  }, [scope, origin])
  return <Context.Provider value={controller}>{children}</Context.Provider>
}
const noopSubscribe = () => () => {}
const serverVersion = () => 0
export const useCreationController = () => {
  const controller = useContext(Context)
  useSyncExternalStore(
    controller?.subscribe ?? noopSubscribe,
    controller?.getVersion ?? serverVersion,
    serverVersion
  )
  return controller
}
export const useCreationDraft = (key: string | null) => {
  const controller = useCreationController()
  const draft = key ? controller?.get(key) : undefined
  return { controller, draft, preview: draft ? createPreview(draft) : null }
}
export const useCreationSection = ({
  key,
  section,
}: {
  key: string
  section: SectionId
}) => {
  const result = useCreationDraft(key)
  return {
    ...result,
    status: result.draft
      ? sectionStatus(result.draft, result.controller?.registration(section))
      : null,
    edit: (
      intent: Parameters<CreationController['editSection']>[0]['intent']
    ) => result.controller?.editSection({ key, section, intent }),
    buffer: (
      input: Omit<
        Parameters<CreationController['editBuffer']>[0],
        'key' | 'section'
      >
    ) => result.controller?.editBuffer({ key, section, ...input }),
    save: () => result.controller?.saveSection({ key, section }),
    reset: () => result.controller?.resetSection({ key, section }),
    discard: () => result.controller?.discardSectionEdits({ key, section }),
  }
}
