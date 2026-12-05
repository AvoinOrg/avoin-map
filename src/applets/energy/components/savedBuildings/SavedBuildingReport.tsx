import { useId, useMemo, useState } from 'react'
import { useTranslate } from '@tolgee/react'
import { AppRouteLink } from '#/common/navigation/appRouteLinks'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import { IntoSidebarPanelExtensionPanelSlot } from '#/components/Sidebar'
import { BuildingInfoTabPages } from 'applets/energy/components/BuildingInfoPanel'
import type { SavedReportWater } from 'applets/energy/components/renovation/RenovationTab'
import { useRenovationController } from 'applets/energy/components/renovation/useRenovationController'
import SavedBuildingDetailView, {
  BuildingDetailRows,
} from 'applets/energy/components/SavedBuildingDetailView'
import { UtilitiesCopy } from 'applets/energy/components/buildingCreation/UtilitiesCopy'
import { deriveEnergymapBuildingInfoPanelTopology } from 'applets/energy/common/buildingInfoPanelTopology'
import {
  ENERGYMAP_BUILDING_INFO_PROVENANCE_IDS,
  ENERGYMAP_DERIVED_WATER_PROVENANCE_INPUT_IDS,
  ENERGYMAP_USER_OVERRIDE_WATER_PROVENANCE_INPUT_IDS,
} from 'applets/energy/common/buildingInfoProvenance'
import {
  resolveSavedReportInput,
  resolveSavedReportWater,
  savedReportObservations,
} from 'applets/energy/common/savedBuildings/report'
import { savedBuildingRouteOptions } from 'applets/energy/common/savedBuildings/navigation'
import { createSavedBuildingPresentation } from 'applets/energy/common/savedBuildings/presentation'
import type { SavedBuilding } from 'applets/energy/common/savedBuildings/schema'

const ns = 'energiakartta'
export const ReportCopy = ({ name }: { name: string }) => (
  <TText ns={ns} keyName={`saved_report.${name}`} />
)

const topology = deriveEnergymapBuildingInfoPanelTopology([], {
  renovationAvailable: true,
})
const reportFields = new Set([
  'main_purpose',
  'construction_year',
  'heating_energy_source',
  'heating_method',
  'floor_area',
])

export const savedBuildingName = (document: SavedBuilding) =>
  document.display_name ||
  document.effective.details.address_fin ||
  (!document.base && document.last_known_summary.address_fin) ||
  document.building_key

const focusTitle = (node: HTMLHeadingElement | null) => node?.focus()

export const SavedBuildingReport = ({
  document,
  identity,
  locale,
  visible,
  stale,
  refreshing,
  mobile,
  fullscreen,
  onRefresh,
  onCollapse,
  onClose,
}: {
  document: SavedBuilding
  identity: string
  locale: string
  visible: boolean
  stale: boolean
  refreshing: boolean
  mobile: boolean
  fullscreen: boolean
  onRefresh: () => void
  onCollapse: () => void
  onClose: () => void
}) => {
  const { t } = useTranslate(ns)
  const [selectedYear, setSelectedYear] = useState('')
  const yearId = useId()
  const controller = useRenovationController(identity)
  const input = useMemo(() => resolveSavedReportInput(document), [document])
  if (!visible) return null

  const observations = savedReportObservations(document)
  const years = [
    ...new Set(
      observations.flatMap(({ year }) => (year == null ? [] : [year]))
    ),
  ].sort((a, b) => b - a)
  const year = years.some((value) => String(value) === selectedYear)
    ? selectedYear
    : ''
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const { count, personal, applicable, estimate } =
    resolveSavedReportWater(document)
  const { details } = createSavedBuildingPresentation(document, locale)
  const residentsLink = savedBuildingRouteOptions({
    buildingKey: document.building_key,
    section: 'property',
    focus: 'residents',
  })
  const water: SavedReportWater = {
    personal,
    result:
      estimate.status === 'complete'
        ? {
            status: 'available',
            amount: estimate.cubicMetersPerYear,
            value: {
              text: {
                type: 'plain',
                text: number.format(estimate.cubicMetersPerYear),
              },
              status: 'estimate',
              sourceProperties: [
                personal
                  ? 'scenario_inputs.resident_count'
                  : 'details.floor_area',
              ],
              provenance: {
                id: ENERGYMAP_BUILDING_INFO_PROVENANCE_IDS.WATER_ANNUAL,
                inputIds: [
                  ...(personal
                    ? ENERGYMAP_USER_OVERRIDE_WATER_PROVENANCE_INPUT_IDS
                    : ENERGYMAP_DERIVED_WATER_PROVENANCE_INPUT_IDS),
                ],
              },
            },
          }
        : {
            status: 'unavailable',
            reason: {
              type: 'translation',
              keyName: !applicable
                ? `saved_building.applicability.${document.effective.resident_count_applicability}`
                : count === null
                  ? 'saved_building.availability.user_unknown'
                  : count === undefined
                    ? 'sidebar.building_info.panels.energy.unsupported.water'
                    : 'sidebar.building_info.panels.energy.water.invalid_resident_count',
            },
          },
    residentDetails: applicable && (
      <Box sx={{ my: 2 }} data-testid="saved-report-residents">
        <Box component="p" sx={{ my: 0.5 }}>
          <TText ns={ns} keyName="saved_building.field.resident_count" />
          {' · '}
          {count == null ? (
            <TText
              ns={ns}
              keyName={`saved_building.availability.${count === null ? 'user_unknown' : 'missing'}`}
            />
          ) : (
            number.format(count)
          )}
          {typeof count === 'number' && (
            <>
              {' '}
              ·{' '}
              <ReportCopy
                name={personal ? 'resident_user' : 'resident_estimate'}
              />
            </>
          )}
        </Box>
        <AppRouteLink {...residentsLink} sx={{ textDecoration: 'underline' }}>
          <ReportCopy name="edit_residents" />
        </AppRouteLink>
      </Box>
    ),
  }

  const reportedUtilities = (
    <Box
      component="section"
      data-testid="saved-report-observations"
      sx={{ mt: 3, fontSize: '.875rem' }}
    >
      <Box component="h2" sx={{ fontSize: '1rem' }}>
        <ReportCopy name="reported_utilities" />
      </Box>
      <Box component="p">
        <UtilitiesCopy name="personal_notice" />
      </Box>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1,
          '& select': {
            font: 'inherit',
            border: '1px solid #bbb',
            borderRadius: 2,
            px: 1,
            py: 0.5,
          },
        }}
      >
        <label htmlFor={yearId}>
          <ReportCopy name="observation_year" />
        </label>
        <select
          id={yearId}
          value={year}
          onChange={(event) => setSelectedYear(event.currentTarget.value)}
        >
          <option value="">{t('saved_report.all_years')}</option>
          {years.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </Box>
      <Box
        component="dl"
        sx={{ display: 'flex', flexWrap: 'wrap', gap: 3, mb: 0 }}
      >
        {observations
          .filter(
            (observation) => year === '' || String(observation.year) === year
          )
          .map(({ field, amount, year }) => (
            <Box key={field.name}>
              <dt>
                <UtilitiesCopy name={`field.${field.name}`} />
              </dt>
              <Box component="dd" sx={{ m: 0 }}>
                {amount == null ? (
                  <UtilitiesCopy
                    name={`status.${amount === null ? 'unknown' : 'missing'}`}
                  />
                ) : (
                  `${number.format(amount)} ${field.unit}`
                )}
                {year != null
                  ? ` · ${year}`
                  : amount !== undefined && (
                      <>
                        {' '}
                        · <ReportCopy name="undated" />
                      </>
                    )}
              </Box>
            </Box>
          ))}
      </Box>
    </Box>
  )

  return (
    <IntoSidebarPanelExtensionPanelSlot panelId="main">
      <BuildingInfoTabPages
        locale={locale}
        topology={topology}
        missingData={null}
        renovation={{
          input,
          controller,
          identity,
          savedWater: water,
          reportedUtilities,
          readState: stale ? 'retained' : 'saved',
        }}
        forceMobileLayout={mobile}
        isDesktopFullscreenLayout={fullscreen}
        onClose={onClose}
        onCollapse={onCollapse}
        ariaLabels={{
          close: t('sidebar.building_info.aria.close'),
          collapse: t('sidebar.building_info.aria.collapse'),
          overview: t('sidebar.building_info.aria.open_overview'),
          renovation: t('sidebar.building_info.aria.open_renovation'),
        }}
        reportIntro={
          <Box
            component="header"
            data-testid="energy-saved-report"
            sx={{
              px: { mobile: 3, desktop: 6 },
              pt: 7,
              pb: 3,
              overflowWrap: 'anywhere',
            }}
          >
            <Box
              component="h1"
              tabIndex={-1}
              ref={focusTitle}
              sx={{ fontSize: '1.25rem', mt: 0 }}
            >
              <TText ns={ns} keyName="creation.report" />
            </Box>
            <Box component="p" sx={{ fontWeight: 600, mb: 0.5 }}>
              {savedBuildingName(document)}
            </Box>
            <Box component="p" sx={{ mt: 0, fontSize: '.875rem' }}>
              {document.building_key}
            </Box>
            {!document.base && (
              <Box component="p" sx={{ fontSize: '.875rem' }}>
                <TText ns={ns} keyName="saved_building.historical_identity" />
              </Box>
            )}
            <AppRouteLink
              {...savedBuildingRouteOptions({
                buildingKey: document.building_key,
                section: 'property',
              })}
              sx={{ textDecoration: 'underline' }}
            >
              <ReportCopy name="back_to_form" />
            </AppRouteLink>
            {(stale || refreshing) && (
              <Box role={stale ? 'alert' : 'status'} sx={{ mt: 2 }}>
                <TText
                  ns={ns}
                  keyName={
                    stale
                      ? 'saved_building.stale_detail'
                      : 'saved_building.refreshing'
                  }
                />
                {stale && (
                  <Button onClick={onRefresh}>
                    <TText ns={ns} keyName="saved_building.retry" />
                  </Button>
                )}
              </Box>
            )}
          </Box>
        }
        reportBuildingDetails={
          <>
            <Box component="h2" sx={{ fontSize: '1rem', mt: 0 }}>
              <TText ns={ns} keyName="saved_building.details" />
            </Box>
            <BuildingDetailRows
              rows={details.filter(({ field }) => reportFields.has(field))}
            />
            <Box component="details" sx={{ mt: 2 }}>
              <Box component="summary" sx={{ cursor: 'pointer' }}>
                <TText ns={ns} keyName="creation.detail" />
              </Box>
              <SavedBuildingDetailView document={document} context="report" />
            </Box>
          </>
        }
      />
    </IntoSidebarPanelExtensionPanelSlot>
  )
}
