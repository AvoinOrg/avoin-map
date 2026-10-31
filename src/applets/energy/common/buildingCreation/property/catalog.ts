import { z } from 'zod'
import { resolveBuildingApiOrigin } from 'applets/energy/common/savedBuildings/config'

export const PURPOSE_CATALOG_VERSION =
  'sha256:79cbd736677205cb55d016713667c0199738b8030a76183579c954386bd0aac0'
export const PurposeCatalogSchema = z
  .strictObject({
    schema_version: z.literal(1),
    catalog_id: z.literal('rytj/avoin_rakennusluokitus'),
    catalog_version: z.string().regex(/^sha256:[0-9a-f]{64}$/),
    source_uri: z.literal(
      'http://uri.suomi.fi/codelist/rytj/avoin_rakennusluokitus'
    ),
    provider: z.string(),
    scheme: z.literal('avoin_rakennusluokitus'),
    upstream_version: z.string().nullable(),
    upstream_modified_at: z.iso.datetime({ offset: true }).nullable(),
    retrieved_at: z.iso.datetime({ offset: true }),
    freshness_status: z.literal('pinned_snapshot'),
    attribution: z.string(),
    product_support: z.enum(['pending', 'adopted']),
    approval_reference: z.string().min(1).max(500).nullable().optional(),
    scheme_status: z.string(),
    choices: z
      .array(
        z.strictObject({
          code: z.string().min(1).max(16),
          label_fi: z.string().nullable(),
          label_sv: z.string().nullable(),
          label_en: z.string().nullable(),
          lifecycle: z.enum(['active', 'deprecated', 'withdrawn', 'unknown']),
          upstream_status: z.string(),
          valid_from: z.iso.date().nullable(),
          valid_until: z.iso.date().nullable(),
          selectable: z.boolean(),
        })
      )
      .min(1)
      .max(10000),
  })
  .refine(
    (catalog) =>
      catalog.product_support === 'adopted' &&
      catalog.catalog_version === PURPOSE_CATALOG_VERSION &&
      new Set(catalog.choices.map((c) => c.code)).size ===
        catalog.choices.length &&
      ['01', '02', '03', '04', '05', '06', '07'].every((code) =>
        catalog.choices.some((c) => c.code === code && c.selectable)
      )
  )
export type PurposeCatalog = z.infer<typeof PurposeCatalogSchema>
export const fetchPurposeCatalog = async ({
  origin,
  signal,
}: {
  origin: string
  signal: AbortSignal
}) => {
  const response = await fetch(
    resolveBuildingApiOrigin(origin) + '/energy-data/building-purpose-choices',
    {
      signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    }
  )
  if (response.status !== 200) throw new Error('Purpose catalog unavailable')
  return PurposeCatalogSchema.parse(await response.json())
}
