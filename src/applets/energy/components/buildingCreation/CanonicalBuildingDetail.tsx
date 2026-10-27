import { Box } from '#/common/style/theme'
import TText from '#/components/common/TText'
import {
  BuildingDetailRows,
  BuildingCertificate,
} from '../SavedBuildingDetailView'
import { SAVED_DETAIL_FIELDS } from 'applets/energy/common/savedBuildings/presentation'
import type { CanonicalBuildingV1 } from 'applets/energy/common/savedBuildings/schema'

const copy = (name: string) => (
  <TText ns="energiakartta" keyName={`saved_building.${name}`} />
)
export const CanonicalBuildingDetail = ({
  canonical,
}: {
  canonical: CanonicalBuildingV1
}) => (
  <Box
    data-testid="creation-canonical-detail"
    sx={{ fontSize: '.875rem', overflowWrap: 'anywhere' }}
  >
    <Box component="p">
      {copy('canonical_key')}: {canonical.building_key}
    </Box>
    <Box component="h2" sx={{ fontSize: '1rem' }}>
      {copy('current_identity')}
    </Box>
    <BuildingDetailRows
      rows={Object.entries(canonical.identity).map(([field, value]) => ({
        field,
        value,
        provenance: canonical.field_provenance[`identity.${field}`],
      }))}
    />
      <Box component="h2" sx={{ fontSize: '1rem' }}>
        <TText ns="energiakartta" keyName="creation.source_details" />
    </Box>
    <BuildingDetailRows
      rows={SAVED_DETAIL_FIELDS.map((field) => ({
        field,
        value: canonical.details[field],
        provenance: canonical.field_provenance[`details.${field}`],
        availability: canonical.source_availability[`details.${field}`],
        codeLabel:
          field === 'main_purpose' ||
          field === 'heating_method' ||
          field === 'heating_energy_source'
            ? (canonical.code_labels?.[field] ?? undefined)
            : undefined,
      }))}
    />
    <Box component="h2" sx={{ fontSize: '1rem' }}>
      {copy('selected_certificate')}
    </Box>
    <Box component="p">{copy('official_notice')}</Box>
    <BuildingCertificate
      value={canonical.certificate}
      provenance={canonical.field_provenance}
    />
    <Box component="h2" sx={{ fontSize: '1rem' }}>
      {copy('published_certificate')}
    </Box>
    <BuildingCertificate
      value={canonical.published_certificate}
      published
      provenance={canonical.field_provenance}
    />
    <Box component="h2" sx={{ fontSize: '1rem' }}>
      {copy('model')}
    </Box>
    <Box component="p">{copy('no_recalculation')}</Box>
    <BuildingDetailRows
      rows={Object.entries(canonical.model)
        .filter(
          ([, value]) =>
            value === null ||
            ['string', 'number', 'boolean'].includes(typeof value)
        )
        .map(([field, value]) => ({
          field,
          value: value as string | number | boolean | null,
          provenance: canonical.field_provenance[`model.${field}`],
        }))}
    />
    <Box component="h2" sx={{ fontSize: '1rem' }}>
      {copy('sources')}
    </Box>
    <BuildingDetailRows
      rows={[
        { field: 'resolved_at', value: canonical.resolved_at },
        { field: 'source_observed_at', value: canonical.source_observed_at },
        ...Object.entries(canonical.sources).flatMap(([field, source]) => [
          { field, value: null, availability: source },
          { field: 'upstream_modified_at', value: source.upstream_modified_at },
          { field: 'imported_at', value: source.imported_at },
        ]),
      ]}
    />
  </Box>
)
