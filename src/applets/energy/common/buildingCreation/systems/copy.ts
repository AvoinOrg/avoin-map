import type { DraftEntry } from 'applets/energy/common/buildingCreation/controller'
import {
  snapshotValues,
  type PersonalValues,
} from 'applets/energy/common/buildingCreation/fields'
import {
  controlOwner,
  type ControlKey,
} from 'applets/energy/common/buildingCreation/systems/controls'
import { SYSTEMS_PATHS } from 'applets/energy/common/buildingCreation/systems/model'
import {
  SYSTEMS_PATH,
  SystemsSchema,
  SourceIdSchema,
  type Systems,
} from 'applets/energy/common/savedBuildings/hvac'
import type { SavedBuilding } from 'applets/energy/common/savedBuildings/schema'

const hasAnswers = (systems: Systems | null) =>
  systems === null ||
  (['heating', 'cooling', 'ventilation'] as const).some((key) =>
    Object.hasOwn(systems, key)
  ) ||
  (['heated_quantities', 'equipment'] as const).some(
    (key) =>
      Object.hasOwn(systems, key) &&
      (systems[key] === null || Object.keys(systems[key] ?? {}).length > 0)
  )

// Only validated owner-personal leaves enter this projection. Never consult
// effective/base/provenance, including when personal answers are absent.
export const projectSystemsCopy = ({
  document,
  destination,
  uuid = () => crypto.randomUUID(),
}: {
  document: SavedBuilding
  destination: DraftEntry
  uuid?: () => string
}): PersonalValues => {
  const set: PersonalValues = {}
  for (const path of SYSTEMS_PATHS) {
    if (path === SYSTEMS_PATH) continue
    const leaf = path.slice('overrides.'.length)
    if (Object.hasOwn(document.overrides, leaf))
      Object.assign(set, {
        [path]: document.overrides[leaf as keyof typeof document.overrides],
      })
  }
  if (
    (document.schema_version === 3 || document.schema_version === 5) &&
    Object.hasOwn(document.scenario_inputs, 'systems')
  ) {
    const systems = SystemsSchema.nullable().parse(
      document.scenario_inputs.systems
    )
    if (hasAnswers(systems)) {
      if (systems?.heating) {
        const used = new Set([
          ...systems.heating.sources.map((source) => source.source_id),
          ...(destination.values[SYSTEMS_PATH]?.heating?.sources ?? []).map(
            (source) => source.source_id
          ),
          ...(destination.baseline?.document.schema_version === 3 ||
          destination.baseline?.document.schema_version === 5
            ? (destination.baseline.document.scenario_inputs.systems?.heating
                ?.sources ?? [])
            : []
          ).map((source) => source.source_id),
        ])
        const remap = new Map<string, string>()
        for (const source of systems.heating.sources) {
          let id: string | undefined
          // Fail closed if a broken UUID provider cannot produce fresh IDs.
          for (let attempt = 0; attempt < 100; attempt++) {
            const candidate = SourceIdSchema.parse(uuid())
            if (!used.has(candidate)) {
              id = candidate
              break
            }
          }
          if (!id) throw new Error('Unable to allocate heating identity')
          used.add(id)
          remap.set(source.source_id, id)
          source.source_id = id
        }
        if (systems.heating.primary_source_id != null)
          systems.heating.primary_source_id = remap.get(
            systems.heating.primary_source_id
          )!
      }
      set[SYSTEMS_PATH] = systems
    }
  }
  return snapshotValues(set)
}

export const copyReplacesAnswers = ({
  entry,
  set,
}: {
  entry: DraftEntry
  set: PersonalValues
}) =>
  Object.keys(set).some(
    (path) =>
      Object.hasOwn(entry.values, path) ||
      Object.keys(entry.buffers ?? {}).some(
        (control) => controlOwner(control as ControlKey) === path
      )
  )
