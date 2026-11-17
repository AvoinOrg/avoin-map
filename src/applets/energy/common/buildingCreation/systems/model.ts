import {
  HVAC_CAPABILITY,
  SYSTEMS_PATH,
  type Systems,
  type HeatingSource,
} from '../../savedBuildings/hvac'
import type { HvacCatalog } from '../../savedBuildings/hvacCatalog'
import { createPreview, dirtyPaths, type DraftEntry } from '../controller'
import type { PersonalValues, WritablePath } from '../fields'
import { sourceControl, type SystemsControl } from './controls'

export const SYSTEMS_PATHS = [
  SYSTEMS_PATH,
  'overrides.floor_area',
  'overrides.heating_method',
  'overrides.heating_energy_source',
  'overrides.ventilation_type_id',
  'overrides.ventilation_description',
] as const satisfies readonly WritablePath[]
export const editableSystems = (value: Systems | null | undefined): Systems =>
  value === null
    ? {
        defaults_version: HVAC_CAPABILITY,
        heating: null,
        heated_quantities: null,
        cooling: null,
        ventilation: null,
        equipment: null,
      }
    : { ...(value ?? { defaults_version: HVAC_CAPABILITY }) }
// Expanding a null ancestor must retain its explicit unknown sibling answers.
export const editableQuantities = (value: Systems['heated_quantities']) =>
  value === null
    ? {
        total_area_m2: null,
        total_volume_m3: null,
        residential_area_m2: null,
        residential_volume_m3: null,
      }
    : { ...value }
export const editableEquipment = (value: Systems['equipment']) =>
  value === null
    ? {
        geothermal_installed: null,
        solar_panels_installed: null,
        energy_storage_ready: null,
      }
    : { ...value }
export const selectSources = ({
  systems,
  codes,
  uuid = () => crypto.randomUUID(),
}: {
  systems: Systems
  codes: string[]
  uuid?: () => string
}): Systems => {
  const previous = systems.heating
  const sources = codes.map(
    (code) =>
      previous?.sources.find((source) => source.source_code === code) ?? {
        source_id: uuid(),
        source_code: code,
      }
  )
  return {
    ...systems,
    heating: {
      sources,
      ...(previous && Object.hasOwn(previous, 'primary_source_id')
        ? {
            primary_source_id: sources.some(
              (source) => source.source_id === previous.primary_source_id
            )
              ? previous.primary_source_id
              : null,
          }
        : previous === null
          ? { primary_source_id: null }
          : {}),
    },
  }
}
export const replaceSource = ({
  systems,
  id,
  code,
  uuid = () => crypto.randomUUID(),
}: {
  systems: Systems
  id: string
  code: string
  uuid?: () => string
}): Systems => {
  if (
    !systems.heating ||
    !systems.heating.sources.some((source) => source.source_id === id)
  )
    return systems
  const source = { source_id: uuid(), source_code: code }
  return {
    ...systems,
    heating: {
      ...systems.heating,
      sources: systems.heating.sources.map((item) =>
        item.source_id === id ? source : item
      ),
      ...(systems.heating.primary_source_id === id
        ? { primary_source_id: source.source_id }
        : {}),
    },
  }
}
export const updateSource = ({
  systems,
  source,
}: {
  systems: Systems
  source: HeatingSource
}): Systems => ({
  ...systems,
  heating: {
    ...systems.heating,
    sources: (systems.heating?.sources ?? []).map((item) =>
      item.source_id === source.source_id ? source : item
    ),
  },
})

export type NumericInput =
  | { kind: 'empty' }
  | { kind: 'invalid' }
  | { kind: 'value'; value: number }
export const parsePersonalNumber = (raw: string): NumericInput => {
  const token = raw.trim().replace(',', '.')
  if (!token) return { kind: 'empty' }
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token))
    return { kind: 'invalid' }
  const value = Number(token)
  if (
    !Number.isFinite(value) ||
    (value === 0 && /[1-9]/.test(token.split(/[eE]/)[0]))
  )
    return { kind: 'invalid' }
  // Compare integral decimal tokens exactly before binary64 conversion. Some
  // integers above MAX_SAFE_INTEGER are exact (e.g. 9007199254740992).
  const [mantissa, exp = '0'] = token.toLowerCase().split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const digits = (whole + fraction).replace(/^[+]/, '')
  const shift = Number(exp) - fraction.length
  if (value !== 0 || /[1-9]/.test(digits)) {
    if (Math.abs(shift) > 10000) return { kind: 'invalid' }
    const numerator = BigInt(digits || '0')
    const denominator = shift < 0 ? 10n ** BigInt(-shift) : 1n
    const integer =
      shift >= 0 ? numerator * 10n ** BigInt(shift) : numerator / denominator
    if (
      (shift >= 0 || numerator % denominator === 0n) &&
      (!Number.isInteger(value) || BigInt(value) !== integer)
    )
      return { kind: 'invalid' }
  }
  return { kind: 'value', value }
}
export const invalidSystemsControls = ({
  values,
  entry,
  catalog,
}: {
  values: Readonly<PersonalValues>
  entry: DraftEntry
  catalog: HvacCatalog | null
}): readonly SystemsControl[] => {
  const systems = values[SYSTEMS_PATH]
  if (!systems) return []
  const old =
    entry.baseline?.document.schema_version === 3 ||
    entry.baseline?.document.schema_version === 5
      ? entry.baseline.document.scenario_inputs.systems
      : null
  const errors: SystemsControl[] = []
  for (const source of systems.heating?.sources ?? []) {
    const retained =
      entry.baseline &&
      old?.heating?.sources.some(
        (item) =>
          item.source_id === source.source_id &&
          item.source_code === source.source_code
      )
    if (
      !retained &&
      !catalog?.heating_choices.some(
        (item) => item.code === source.source_code && item.selectable
      )
    )
      errors.push(sourceControl(source.source_id))
  }
  const selected = (value: Systems['cooling'] | Systems['ventilation']) =>
    value?.kind === 'selected'
      ? 'codes' in value
        ? value.codes
        : [value.code]
      : value?.kind === 'multiple'
        ? value.codes
        : []
  for (const group of ['cooling', 'ventilation'] as const)
    if (
      selected(systems[group]).some(
        (code) =>
          !(entry.baseline && selected(old?.[group]).includes(code)) &&
          !catalog?.[`${group}_choices`].some(
            (choice) => choice.code === code && choice.selectable
          )
      )
    )
      errors.push(`${SYSTEMS_PATH}:${group}`)
  return errors
}
// The section saves S atomically; the form uses the same errors at each control.
export const validateSystems = (
  input: Parameters<typeof invalidSystemsControls>[0]
): readonly WritablePath[] =>
  invalidSystemsControls(input).length ? [SYSTEMS_PATH] : []
export const systemsCompletion = (entry: DraftEntry) => {
  const required = ['overrides.floor_area', 'overrides.heating_method'] as const
  if (
    (entry.baseline?.document.schema_version === 3 ||
      entry.baseline?.document.schema_version === 5) &&
    !dirtyPaths(entry, required).length
  )
    return entry.baseline.document.input_status.systems
  const preview = createPreview(entry),
    missing_paths: string[] = [],
    unavailable_paths: string[] = []
  for (const path of required) {
    const key = path.slice(10) as 'floor_area' | 'heating_method',
      source = preview.provenance[`details.${key}`]
    if (
      entry.buffers?.[path]?.invalid ||
      !source ||
      [
        'source_unavailable',
        'not_projected',
        'invalid',
        'unsupported',
      ].includes(source.status)
    )
      unavailable_paths.push(`details.${key}`)
    else if (preview.details[key] == null) missing_paths.push(`details.${key}`)
  }
  return {
    completeness: unavailable_paths.length
      ? ('unavailable' as const)
      : missing_paths.length
        ? ('incomplete' as const)
        : ('complete' as const),
    missing_paths,
    unavailable_paths,
  }
}
