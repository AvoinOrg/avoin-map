import { SavedUtilitiesInputs } from './savedBuildings/SavedUtilitiesInputs'
import { SavedSystemsInputs } from './savedBuildings/SavedSystemsInputs'
import { SavedRenovationsInputs } from './savedBuildings/SavedRenovationsInputs'
import React from 'react'
import { useTranslate, useTolgee } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import TText from '#/components/common/TText'
import {
  SAVED_FIELD_LABELS,
  createSavedBuildingPresentation,
  summaryAddress,
  type SavedDetailRow,
} from 'applets/energy/common/savedBuildings/presentation'
import type {
  AvailabilityV1,
  CertificateV1,
  FieldProvenanceV1,
  PublishedCertificateV1,
  SavedBuilding,
} from 'applets/energy/common/savedBuildings/schema'

const ns = 'energiakartta'
const Copy = ({ name }: { name: string }) => (
  <TText ns={ns} keyName={`saved_building.${name}`} />
)
const Field = ({ name }: { name: string }) => {
  const leaf = name.split('.').at(-1)!
  return SAVED_FIELD_LABELS.has(leaf) ? (
    <Copy name={`field.${leaf}`} />
  ) : (
    <>
      <Copy name="field.source_field" /> ({name})
    </>
  )
}
const Value = ({
  value,
  unit,
  status,
}: {
  value: SavedDetailRow['value']
  unit?: string
  status?: string
}) => {
  const { t } = useTranslate(ns)
  return value == null ? (
    <Copy name={`availability.${status ?? 'missing'}`} />
  ) : (
    <>
      {typeof value === 'boolean'
        ? t(`saved_building.${value ? 'yes' : 'no'}`)
        : String(value)}
      {unit ? ` ${unit}` : ''}
    </>
  )
}
const Section = ({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) => (
  <Box
    component="section"
    className="saved-building-detail-section"
    sx={{ mt: 3 }}
  >
    <Box component="h2" sx={{ fontSize: '1rem', mb: 1.5 }}>
      <Copy name={title} />
    </Box>
    {children}
  </Box>
)

export const BuildingDetailRows = ({ rows }: { rows: SavedDetailRow[] }) => (
  <Box component="dl" sx={{ m: 0 }}>
    {rows.map((row, index) => (
      <Box
        key={`${row.field}-${index}`}
        sx={{ borderBottom: '1px solid #ddd', py: 1.25 }}
      >
        <Box component="dt" sx={{ fontSize: '.75rem', color: '#555' }}>
          <Field name={row.field} />
        </Box>
        <Box
          component="dd"
          sx={{
            m: 0,
            mt: 0.25,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          }}
        >
          <Value
            value={row.value}
            unit={row.unit}
            status={row.availability?.status ?? row.provenance?.status}
          />
          {row.codeLabel && (
            <Box component="p" sx={{ fontSize: '.75rem' }}>
              {Object.entries(row.codeLabel)
                .filter(([, label]) => label != null)
                .map(([language, label]) => (
                  <Box
                    component="span"
                    key={language}
                    lang={language.slice(-2)}
                    sx={{ mr: 1 }}
                  >
                    {language.slice(-2)}: {label}
                  </Box>
                ))}
            </Box>
          )}
          {row.provenance && (
            <Box
              component="span"
              sx={{ display: 'block', mt: 0.5, fontSize: '.75rem' }}
            >
              <Copy name={`origin.${row.provenance.origin}`} />
              {row.provenance.is_override && (
                <>
                  {' '}
                  · <Copy name="personal" />
                </>
              )}
            </Box>
          )}
          {(row.provenance || row.hasOriginal || row.availability) && (
            <Box
              component="details"
              sx={{
                mt: 0.5,
                fontSize: '.75rem',
                '& summary': { cursor: 'pointer', width: 'fit-content' },
              }}
            >
              <Box component="summary">
                <Copy name="provenance" /> · <Field name={row.field} />
              </Box>
              {row.hasOriginal && (
                <Box component="p">
                  <Copy name="source_value" />:{' '}
                  <Value value={row.original} unit={row.unit} />
                </Box>
              )}
              <Box component="p">
                <Copy name="availability_label" />:{' '}
                <Copy
                  name={`availability.${row.availability?.status ?? row.provenance?.status ?? 'missing'}`}
                />
              </Box>
              {row.provenance && (
                <>
                  {row.provenance.source && (
                    <Box component="p">
                      <Copy name="source" />: {row.provenance.source}
                    </Box>
                  )}
                  {row.provenance.source_language && (
                    <Box component="p">
                      <Copy name="source_language" />:{' '}
                      {row.provenance.source_language}
                    </Box>
                  )}
                  <Box component="p">
                    <Copy name="source_observed_at" />:{' '}
                    <Value value={row.provenance.source_observed_at} />
                  </Box>
                  <Box component="p">
                    <Copy name="upstream_modified_at" />:{' '}
                    <Value value={row.provenance.upstream_modified_at} />
                  </Box>
                  {!!row.provenance.dependencies?.length && (
                    <Box component="p">
                      <Copy name="dependencies" />:{' '}
                      {row.provenance.dependencies.join(', ')}
                    </Box>
                  )}
                </>
              )}
              {(row.availability?.reason || row.provenance?.reason) && (
                <Box component="p">
                  <Copy name="reason" />:{' '}
                  {row.availability?.reason ?? row.provenance?.reason}
                </Box>
              )}
            </Box>
          )}
        </Box>
      </Box>
    ))}
  </Box>
)

const certificateFields = [
  'certificate_id',
  'building_identifier',
  'version',
  'signed_at',
  'valid_until',
  'inspection_date',
  'energy_class',
  'previous_class',
  'class_scale_year',
  'history_count',
  'heated_net_area',
  'ventilation_type_id',
  'ventilation_type_label_fi',
  'ventilation_type_label_sv',
  'ventilation_description_fi',
  'ventilation_description_sv',
  'recommendations_fi',
  'recommendations_sv',
  'publication_comparison',
  'imported_at',
] as const
const publishedFields = [
  'source',
  'energy_class',
  'previous_class',
  'class_scale_year',
  'valid_until',
  'heated_net_area',
  'ventilation_type_id',
  'ventilation_description_fi',
  'ventilation_description_sv',
  'recommendations_fi',
  'recommendations_sv',
] as const
export const BuildingCertificate = ({
  value,
  published = false,
  provenance,
}: {
  value: CertificateV1 | PublishedCertificateV1 | null | undefined
  published?: boolean
  provenance: Record<string, FieldProvenanceV1>
}) => (
  <>
    {!value ? (
      <Copy name="availability.source_unavailable" />
    ) : (
      <BuildingDetailRows
        rows={(published ? publishedFields : certificateFields).map(
          (field) => ({
            field,
            value: (value as Record<string, SavedDetailRow['value']>)[field],
            unit: field === 'heated_net_area' ? 'm²' : undefined,
            availability: value.field_availability?.[field],
            provenance:
              provenance[
                `${published ? 'published_certificate' : 'certificate'}.${field}`
              ],
          })
        )}
      />
    )}
  </>
)

const overviewSx = {
  fontSize: '0.75rem',
  '& .saved-building-detail-section': { mt: 4 },
  '& .saved-building-detail-section:first-child': { mt: 0 },
  '& .saved-building-detail-section > h2': {
    mt: 0,
    fontSize: '0.75rem',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
  },
  '& .saved-building-detail-section > dl > div': {
    display: 'grid',
    gridTemplateColumns: {
      mobile: '1fr',
      desktop: 'minmax(0, 1fr) minmax(0, 1fr)',
    },
    gap: 0.75,
    py: 1.5,
    borderBottom: 0,
    borderTop: '1px solid #d5dad7',
  },
  '& .saved-building-detail-section > dl > div > dd': {
    mt: 0,
    fontWeight: 700,
    textAlign: { mobile: 'left', desktop: 'right' },
    '& details, & span, & p': { fontWeight: 400 },
    '& summary': { ml: { desktop: 'auto' } },
  },
} as const

const SavedBuildingDetailView = ({
  document,
  context = 'overview',
  overviewLayout = false,
}: {
  document: SavedBuilding
  context?: 'overview' | 'report'
  overviewLayout?: boolean
}) => {
  const { t } = useTranslate(ns)
  const language = useTolgee(['language']).getLanguage() ?? 'en'
  const view = createSavedBuildingPresentation(document, language)
  const certificate = document.effective.certificate
  const model = document.effective.model
  const history = document.last_known_summary
  const currentAddress =
    overviewLayout && summaryAddress(document.effective.details)
  const historicalAddress = overviewLayout && summaryAddress(history)
  const availabilityRows = (entries: Record<string, AvailabilityV1>) =>
    Object.entries(entries).map(([field, availability]) => ({
      field,
      value: null,
      availability,
    }))
  const sourceStatus = (
    <Box role="status">
      <Copy
        name={
          document.base_status === 'available'
            ? 'source_available'
            : `source_unavailable.${document.base_unavailable_reason}`
        }
      />
    </Box>
  )
  const currentIdentity = document.base && (
    <Section title="current_identity">
      <BuildingDetailRows
        rows={Object.entries(document.base.identity).map(([field, value]) => ({
          field,
          value,
          provenance: document.field_provenance[`identity.${field}`],
        }))}
      />
    </Section>
  )
  const buildingFacts = (
    <Section title="details">
      <BuildingDetailRows rows={view.details} />
    </Section>
  )
  return (
    <Box
      data-testid="saved-building-detail"
      sx={[
        { fontSize: '.875rem', lineHeight: 1.5, overflowWrap: 'anywhere' },
        overviewLayout && overviewSx,
      ]}
    >
      {overviewLayout ? (
        <Box
          data-testid="saved-building-overview"
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              mobile: 'minmax(0, 1fr)',
              desktop: 'minmax(0, 0.9fr) minmax(0, 1.1fr)',
            },
            alignItems: 'start',
            gap: { mobile: 3, desktop: 2 },
          }}
        >
          <Box
            sx={{
              bgcolor: '#f4f4f4',
              borderRadius: '20px',
              px: { mobile: 3, desktop: 1.5 },
              py: { mobile: 4, desktop: 2 },
            }}
          >
            <Box
              sx={{
                p: { mobile: 2, desktop: 1 },
                border: '1px solid #bdd6ce',
                borderRadius: '12px',
                '& p': { my: 1.5 },
              }}
            >
              <Box
                component="h2"
                sx={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 1.5,
                  m: 0,
                  mb: 2,
                  fontSize: '0.75rem',
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                }}
              >
                <img
                  src="/files/img/common/saved-items/building.svg"
                  alt=""
                  width="10"
                  height="12"
                />
                {document.display_name || <Copy name="details" />}
              </Box>
              <Box
                component="p"
                sx={{ bgcolor: '#fff', borderRadius: '12px', px: 1.5, py: 0.5 }}
              >
                {currentAddress ? (
                  <TText
                    ns={ns}
                    keyName="saved_buildings.current_address"
                    params={{ address: currentAddress }}
                  />
                ) : historicalAddress ? (
                  <TText
                    ns={ns}
                    keyName="saved_buildings.historical_address"
                    params={{ address: historicalAddress }}
                  />
                ) : (
                  <TText
                    ns={ns}
                    keyName="saved_buildings.current_address_unavailable"
                  />
                )}
              </Box>
              <Box
                component="p"
                sx={{ bgcolor: '#fff', borderRadius: '12px', px: 1.5, py: 0.5 }}
              >
                <Copy name="canonical_key" />: {document.building_key}
              </Box>
              <Box component="p">
                <Copy name="read_only" />
              </Box>
              {sourceStatus}
            </Box>
          </Box>
          <Box
            sx={{
              bgcolor: '#f4f4f4',
              borderRadius: '20px',
              px: { mobile: 3, desktop: 2 },
              py: { mobile: 4, desktop: 2 },
            }}
          >
            {buildingFacts}
            {currentIdentity}
          </Box>
        </Box>
      ) : (
        <>
          {context === 'overview' && document.display_name !== null && (
            <Box component="h2" sx={{ fontSize: '1.2rem', mb: 0.5 }}>
              {document.display_name}
            </Box>
          )}
          {context === 'overview' && (
            <Box component="p" sx={{ fontSize: '.75rem' }}>
              <Copy name="canonical_key" />: {document.building_key}
            </Box>
          )}
          <Box
            component="p"
            sx={{ bgcolor: '#daeccb', p: 1.5, borderRadius: '1rem' }}
          >
            <Copy name="read_only" />
          </Box>
          {sourceStatus}
          {currentIdentity}
          {buildingFacts}
        </>
      )}
      <Section title="assumptions">
        {context === 'report' &&
          document.scenario_inputs.personal_energy_class != null && (
            <Box component="p">
              <TText ns={ns} keyName="saved_report.personal_energy_class" />
            </Box>
          )}
        <BuildingDetailRows rows={[view.resident, ...view.personal]} />

        {context === 'overview' && (
          <SavedUtilitiesInputs
            utilities={document.scenario_inputs.utilities}
          />
        )}

        <SavedSystemsInputs document={document} />
        {context === 'report' && (
          <SavedRenovationsInputs
            renovations={document.scenario_inputs.renovations}
          />
        )}
        <Box component="p">
          <Copy name={`resident.${view.resident.presence}`} />
        </Box>
        <Box component="p">
          <Copy
            name={`applicability.${document.effective.resident_count_applicability}`}
          />
        </Box>
      </Section>
      <Section title="selected_certificate">
        <Box component="p">
          <Copy name="official_notice" />
        </Box>
        <BuildingCertificate
          value={certificate}
          provenance={document.field_provenance}
        />
        {certificate?.consumption && (
          <>
            <Box component="h3" sx={{ fontSize: '.875rem' }}>
              <Copy name="consumption" />
            </Box>
            <Box component="p">
              <Copy name="standardized_calculation" />
            </Box>
            <BuildingDetailRows
              rows={[
                {
                  field: 'heated_net_area_m2',
                  value: certificate.consumption.heated_net_area_m2,
                  unit: 'm²',
                },
                {
                  field: 'total_kwh_year',
                  value: certificate.consumption.total_kwh_year,
                  unit: 'kWh/year',
                },
                {
                  field: 'completeness',
                  value: t(
                    `saved_building.completeness.${certificate.consumption.completeness}`
                  ),
                },
                ...certificate.consumption.components.map((component) => ({
                  field: component.carrier,
                  value: component.annual_kwh,
                  unit: 'kWh/year',
                })),
              ]}
            />
            {certificate.consumption.components
              .filter((component) => component.name)
              .map((component) => (
                <Box component="p" key={component.source_slot}>
                  <Field name="other" /> {component.source_slot}:{' '}
                  {component.name}
                </Box>
              ))}
          </>
        )}
      </Section>
      <Section title="published_certificate">
        <Box component="p">
          <Copy name="published_notice" />
        </Box>
        <BuildingCertificate
          value={document.effective.published_certificate}
          published
          provenance={document.field_provenance}
        />
      </Section>
      <Section title="model">
        <Box component="p">
          <Copy name="no_recalculation" />
        </Box>
        {!!document.effective.model_input_divergence?.length && (
          <Box
            role="note"
            sx={{ bgcolor: '#fff4d4', p: 1.5, borderRadius: '1rem' }}
          >
            <Copy name="divergence" />
            <Box component="ul">
              {document.effective.model_input_divergence.map((path) => (
                <li key={path}>
                  <Field name={path.split('.').at(-1)!} />
                </li>
              ))}
            </Box>
          </Box>
        )}
        {model ? (
          <>
            <BuildingDetailRows
              rows={[
                'modeled_energy_class',
                'modeled_energy_e_value',
                'reason',
                'area_source',
                'energy_class',
                'is_energy_class_modeled',
                'energy_class_year',
                'generated_at',
              ].map((field) => ({
                field,
                value: (model as Record<string, SavedDetailRow['value']>)[
                  field
                ],
                availability: model.field_availability?.[field],
                provenance: document.field_provenance[`model.${field}`],
              }))}
            />
            <Box component="h3" sx={{ fontSize: '.875rem' }}>
              <Copy name="published_scenarios" />
            </Box>
            <Box component="p">
              <Copy name="scenario_notice" />
            </Box>
            {Object.entries(model.consumption_scenarios ?? {}).map(
              ([prefix, measures]) => (
                <Box component="details" key={prefix} sx={{ my: 1 }}>
                  <Box component="summary" sx={{ cursor: 'pointer' }}>
                    <Copy name={`scenario.${prefix}`} />
                  </Box>
                  {Object.entries(measures).map(([measure, quantities]) => (
                    <Box key={measure} sx={{ pl: 1 }}>
                      <Box component="h4">
                        <Copy name={`measure.${measure}`} />
                      </Box>
                      <BuildingDetailRows
                        rows={Object.entries(quantities).map(
                          ([field, quantity]) => ({
                            field,
                            value: quantity.value,
                            unit: quantity.unit,
                            availability: quantity,
                          })
                        )}
                      />
                    </Box>
                  ))}
                </Box>
              )
            )}
          </>
        ) : (
          <Copy name="availability.source_unavailable" />
        )}
      </Section>
      <Section title="historical_identity">
        <Box component="p">
          <Copy name="historical_notice" />
        </Box>
        <BuildingDetailRows
          rows={[
            ...(
              [
                'address_fin',
                'postal_code',
                'postal_office_fin',
                'captured_at',
                'source_observed_at',
              ] as const
            ).map((field) => ({ field, value: history[field] })),
            { field: 'longitude', value: history.location?.longitude },
            { field: 'latitude', value: history.location?.latitude },
          ]}
        />
      </Section>
      <Section title="sources">
        {document.base && (
          <>
            <BuildingDetailRows
              rows={[
                { field: 'resolved_at', value: document.base.resolved_at },
                {
                  field: 'source_observed_at',
                  value: document.source_observed_at,
                },
              ]}
            />
            <BuildingDetailRows
              rows={Object.entries(document.base.sources).flatMap(
                ([field, source]) => [
                  { field, value: null, availability: source },
                  {
                    field: 'upstream_modified_at',
                    value: source.upstream_modified_at,
                  },
                  { field: 'imported_at', value: source.imported_at },
                ]
              )}
            />
          </>
        )}
        <Box component="details">
          <Box component="summary" sx={{ cursor: 'pointer' }}>
            <Copy name="availability_label" />
          </Box>
          <BuildingDetailRows
            rows={availabilityRows(document.source_availability)}
          />
        </Box>
      </Section>
    </Box>
  )
}
export default SavedBuildingDetailView
