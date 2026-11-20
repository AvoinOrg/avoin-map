import type { MetricUnit, SelectionToken } from './types'

export const renovationKey = (suffix: string) =>
  `sidebar.building_info.renovation_model.${suffix}`
export const RENOVATION_MEASURES: readonly SelectionToken[] = [
  'aahp',
  'solar',
  'windows',
  'gshp',
  'awhp',
  'roof-insulation',
]
export const MEASURE_KEYS = Object.fromEntries(
  RENOVATION_MEASURES.map((token) => [token, renovationKey(`measure.${token}`)])
) as Record<SelectionToken, string>
export const UNIT_KEYS: Record<MetricUnit, string> = {
  'kWh/year': renovationKey('unit.energy_annual'),
  'kWh/m²/year': renovationKey('unit.energy_area'),
  'EUR/year': renovationKey('unit.cost_annual'),
  'EUR/m²/year': renovationKey('unit.cost_area'),
  'kg CO2/year': renovationKey('unit.co2_annual'),
  'kg CO2/m²/year': renovationKey('unit.co2_area'),
}
export const FIELD_KEYS: Record<string, string> = Object.fromEntries(
  [
    'main_purpose',
    'construction_year',
    'completion_date',
    'heating_energy_source',
    'heating_method',
    'floor_area',
    'heating',
    'buildingKey',
    'selectedBuilding',
  ].map((field) => [field, renovationKey(`field.${field}`)])
)
export const formatRenovationNumber = (amount: number, locale: string) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(amount)
export const formatRenovationPercent = (amount: number, locale: string) =>
  new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 2,
    signDisplay: amount === 0 ? 'auto' : 'always',
  }).format(amount / 100)
