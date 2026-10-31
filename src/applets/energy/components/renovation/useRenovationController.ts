import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import type {
  MetricSelection,
  SelectionToken,
} from 'applets/energy/common/renovation/types'

export type RenovationSelections = {
  topMetric: MetricSelection
  bottomMetric: MetricSelection
  a: SelectionToken[]
  b: SelectionToken[]
}
const initial = (): RenovationSelections => ({
  topMetric: { metric: 'energy', components: ['total'] },
  bottomMetric: { metric: 'energy', components: ['total'] },
  a: [],
  b: [],
})
export type RenovationController = {
  selections: RenovationSelections
  change: <K extends keyof RenovationSelections>(
    key: K,
    value: RenovationSelections[K]
  ) => void
}
type SelectionState = {
  identity: string
  selections: RenovationSelections
  topEnergy: Extract<MetricSelection, { metric: 'energy' }>['components']
  bottomEnergy: Extract<MetricSelection, { metric: 'energy' }>['components']
}
export const freshRenovationState = (identity: string): SelectionState => ({
  identity,
  selections: initial(),
  topEnergy: ['total'],
  bottomEnergy: ['total'],
})
export const RenovationStateContext = createContext<
  [SelectionState, Dispatch<SetStateAction<SelectionState>>] | null
>(null)
export const useRenovationController = (
  identity: string
): RenovationController => {
  const local = useState(() => freshRenovationState(identity))
  const [state, setState] = useContext(RenovationStateContext) ?? local
  useEffect(() => {
    if (state.identity !== identity) setState(freshRenovationState(identity))
  }, [identity, state.identity, setState])
  return {
    selections: state.identity === identity ? state.selections : initial(),
    change: (key, value) =>
      setState((previous) => {
        const current =
          previous.identity === identity
            ? previous
            : freshRenovationState(identity)
        if (key === 'topMetric' || key === 'bottomMetric') {
          const metric = value as MetricSelection
          const memoryKey = key === 'topMetric' ? 'topEnergy' : 'bottomEnergy'
          const previousMetric =
            key === 'topMetric'
              ? current.selections.topMetric
              : current.selections.bottomMetric
          const next =
            metric.metric === 'energy' && previousMetric.metric !== 'energy'
              ? { ...metric, components: current[memoryKey] }
              : metric
          return {
            ...current,
            [memoryKey]:
              next.metric === 'energy' ? next.components : current[memoryKey],
            selections: { ...current.selections, [key]: next },
          }
        }
        return {
          ...current,
          selections: { ...current.selections, [key]: value },
        }
      }),
  }
}
