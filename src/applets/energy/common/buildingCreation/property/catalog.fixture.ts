import { PurposeCatalogSchema, PURPOSE_CATALOG_VERSION } from './catalog'
export const catalogFixture = () =>
  PurposeCatalogSchema.parse({
    schema_version: 1,
    catalog_id: 'rytj/avoin_rakennusluokitus',
    catalog_version: PURPOSE_CATALOG_VERSION,
    source_uri: 'http://uri.suomi.fi/codelist/rytj/avoin_rakennusluokitus',
    provider: 'test',
    scheme: 'avoin_rakennusluokitus',
    upstream_version: null,
    upstream_modified_at: null,
    retrieved_at: '2026-10-30T00:00:00Z',
    freshness_status: 'pinned_snapshot',
    attribution: 'test',
    product_support: 'adopted',
    scheme_status: 'DRAFT',
    choices: ['01', '02', '03', '04', '05', '06', '07'].map((code) => ({
      code,
      label_fi: 'Tyyppi ' + code,
      label_en: 'Purpose ' + code,
      label_sv: null,
      lifecycle: 'unknown',
      upstream_status: 'DRAFT',
      valid_from: null,
      valid_until: null,
      selectable: true,
    })),
  })
