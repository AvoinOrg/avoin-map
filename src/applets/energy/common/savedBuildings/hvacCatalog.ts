import { z } from 'zod'
import {
  HVAC_CAPABILITY,
  HVAC_DIGEST,
  DefaultsVersionSchema,
  DeferredCoefficientsSchema,
  EQUIPMENT_KEYS,
} from './hvac'
import { resolveBuildingApiOrigin } from './config'

const label = z.string().nullable()
const choice = z.strictObject({
  code: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_:-]+$/),
  namespace: z.string(),
  label_fi: label,
  label_sv: label,
  label_en: label,
  source_uri: z.string(),
  upstream_code: label,
  upstream_status: z.enum(['VALID', 'unknown']),
  lifecycle: z.enum(['current', 'deprecated', 'unknown']),
  selectable: z.boolean(),
  applicability_note: label,
})
const ventilation = z.strictObject({
  code: z.string().regex(/^[0-8]$/),
  label_fi: z.string(),
  label_sv: z.string(),
  label_en: z.null(),
  lifecycle: z.literal('unknown'),
  upstream_status: z.literal('not_supplied'),
  selectable: z.boolean(),
  applicability_note: label,
})
export const HvacCatalogSchema = z
  .strictObject({
    schema_version: z.literal(2),
    // The catalog records when HVAC inputs were introduced. Owner requests use v5.
    personal_schema_version: z.literal(3),
    capability_version: z.literal(HVAC_CAPABILITY),
    catalog_id: z.literal('energy-personal-hvac'),
    catalog_version: z.literal(HVAC_DIGEST),
    coverage: z.literal('product_supported_choices_not_national_coverage'),
    freshness: z.literal('pinned_snapshot_not_live'),
    evidence_verified_on: z.literal('2026-10-31'),
    upstream_version: z.null(),
    attribution: z.string(),
    defaults_version: z.literal(HVAC_CAPABILITY),
    accepted_defaults_versions: z.array(DefaultsVersionSchema).length(2),
    heating_namespace: z.literal('ryhti:heating_energy_source'),
    heating_multiplicity: z.literal('unique_choices_optional_primary'),
    heating_share_basis: z.literal(
      'annual_useful_space_heat_excluding_domestic_hot_water'
    ),
    heating_choices: z.array(choice).length(16),
    cooling_namespace: z.literal('energy:cooling'),
    cooling_multiplicity: z.literal('multiple_or_none'),
    cooling_choices: z.array(choice).length(14),
    ventilation_namespace: z.literal('energy_certificate/ilmanvaihtotyyppi'),
    ventilation_multiplicity: z.literal('single_multiple_or_none'),
    ventilation_choices: z.array(ventilation).length(9),
    equipment_choices: z
      .array(
        z.strictObject({
          code: z.enum(EQUIPMENT_KEYS),
          label_fi: z.string(),
          label_sv: z.null().optional(),
          label_en: z.null().optional(),
          source_uri: z.string(),
          meaning: z.enum([
            'self_reported_installation',
            'self_reported_readiness',
          ]),
        })
      )
      .length(3),
    coefficients: DeferredCoefficientsSchema,
    unavailable_capabilities: z.tuple([z.literal('coefficients')]),
  })
  .refine(
    (catalog) =>
      [
        catalog.heating_choices,
        catalog.cooling_choices,
        catalog.ventilation_choices,
        catalog.equipment_choices,
      ].every(
        (choices) =>
          new Set(choices.map((item) => item.code)).size === choices.length
      ) && new Set(catalog.accepted_defaults_versions).size === 2
  )
export type HvacCatalog = z.infer<typeof HvacCatalogSchema>
export class HvacCatalogContractError extends Error {}
export const fetchHvacCatalog = async ({
  origin,
  signal,
}: {
  origin: string
  signal: AbortSignal
}) => {
  const response = await fetch(
    resolveBuildingApiOrigin(origin) + '/energy-data/building-hvac-choices',
    {
      signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    }
  )
  if (response.status === 404) return null // positively known older service
  if (response.status !== 200) throw new Error('HVAC discovery unavailable')
  const value: unknown = await response.json().catch((error) => {
    if (error instanceof SyntaxError)
      throw new HvacCatalogContractError('Malformed HVAC catalog')
    throw error
  })
  // Envelope 1 is the reviewed ventilation-only contract, not structured HVAC.
  // The former envelope is intentionally not activated as structured support.
  // 404 is the normal older-service signal; unknown envelopes fail closed.
  const parsed = HvacCatalogSchema.safeParse(value)
  if (!parsed.success)
    throw new HvacCatalogContractError('Incompatible HVAC discovery')
  const ordered = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(ordered)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([left], [right]) =>
                left < right ? -1 : left > right ? 1 : 0
              )
              .map(([key, child]) => [key, ordered(child)])
          )
        : value
  const content: Record<string, unknown> = Object.fromEntries(
    Object.entries(parsed.data).filter(([key]) => key !== 'catalog_version')
  )
  // The reviewed snapshot omits equipment's default null language fields;
  // the API model may serialize them. Their absence/null has the same meaning.
  content.equipment_choices = parsed.data.equipment_choices.map(
    ({ label_sv: _sv, label_en: _en, ...choice }) => choice
  )
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(ordered(content)))
  )
  if (
    'sha256:' +
      Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0')
      ).join('') !==
    HVAC_DIGEST
  )
    throw new HvacCatalogContractError('HVAC catalog digest mismatch')
  return parsed.data
}
