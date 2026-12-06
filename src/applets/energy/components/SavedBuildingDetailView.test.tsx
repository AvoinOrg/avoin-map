import React from 'react'
import '@testing-library/jest-dom'
import { fireEvent, render, screen } from '@testing-library/react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import { FormatIcu } from '@tolgee/format-icu'
import { AppThemeProvider } from '#/common/style/theme'
import en from '@i18n/energiakartta/en.json'
import fi from '@i18n/energiakartta/fi.json'
import {
  sourceBackedSavedBuilding,
  historicalSavedBuilding,
} from 'applets/energy/common/savedBuildings/__fixtures__/documents'
import { createSavedBuildingPresentation } from 'applets/energy/common/savedBuildings/presentation'
import SavedBuildingDetailView from './SavedBuildingDetailView'

const renderDetail = (
  document: ReturnType<typeof sourceBackedSavedBuilding>,
  locale = 'en',
  layoutProps?: Pick<
    React.ComponentProps<typeof SavedBuildingDetailView>,
    'context' | 'overviewLayout'
  >
) => {
  const tolgee = Tolgee()
    .use(FormatIcu())
    .init({
      language: locale,
      defaultNs: 'energiakartta',
      staticData: { 'en:energiakartta': en, 'fi:energiakartta': fi },
    })
  return render(
    <TolgeeProvider tolgee={tolgee}>
      <AppThemeProvider disableCssBaseline>
        <SavedBuildingDetailView document={document} {...layoutProps} />
      </AppThemeProvider>
    </TolgeeProvider>
  )
}
it.each([
  ['saved overview', { overviewLayout: true }, true],
  ['creation recovery', {}, false],
  ['saved report', { context: 'report' }, false],
] as const)(
  'uses the facts grid only for the saved overview (%s)',
  async (_name, props, hasGrid) => {
    renderDetail(sourceBackedSavedBuilding(), 'en', props)
    const detail = await screen.findByTestId('saved-building-detail')
    expect(detail).toHaveTextContent('0 m²')
    expect(!!screen.queryByTestId('saved-building-overview')).toBe(hasGrid)
    expect(detail).toHaveStyle({ fontSize: hasGrid ? '0.75rem' : '.875rem' })
  }
)
it.each(['fi', 'en'])(
  'renders effective zero, personal unknown, source values, official/published disagreement and model notice (%s)',
  async (locale) => {
    renderDetail(sourceBackedSavedBuilding(), locale)
    const detail = await screen.findByTestId('saved-building-detail')
    expect(detail).toHaveTextContent('0 m²')
    expect(detail).toHaveTextContent('140 m²')
    expect(detail).toHaveTextContent(
      locale === 'en' ? 'Personal unknown' : 'Oma tieto: tuntematon'
    )
    expect(detail).toHaveTextContent('selected-2026')
    expect(detail).toHaveTextContent('120 m²')
    expect(detail).toHaveTextContent('99 m²')
    expect(detail).toHaveTextContent(
      locale === 'en'
        ? 'have not been recalculated'
        : 'ei ole laskettu uudelleen'
    )
    expect(detail).toHaveTextContent(
      locale === 'en' ? 'Personal inputs differ' : 'Omat tiedot poikkeavat'
    )
    expect(detail).not.toHaveTextContent('saved_building.')
    expect(detail.querySelector('input,textarea,button')).toBeNull()
    const summary = detail.querySelector('summary')!
    fireEvent.click(summary)
    expect(summary).toHaveTextContent(locale === 'en' ? 'Address' : 'Osoite')
  }
)
it('keeps source-loss historical identity separate, without inventing certificate/model facts', async () => {
  const document = historicalSavedBuilding()
  document.display_name = '<script>private</script>'
  renderDetail(document)
  const detail = await screen.findByTestId('saved-building-detail')
  expect(detail).toHaveTextContent('Current building source is missing')
  expect(detail).toHaveTextContent('Example street 1')
  expect(detail).toHaveTextContent('not current source facts')
  expect(detail).toHaveTextContent('Resident count is explicitly unknown')
  expect(detail).not.toHaveTextContent('selected-2026')
  expect(detail.querySelector('script')).toBeNull()
  expect(detail).toHaveTextContent('<script>private</script>')
})
it('retains resident absent/null/supplied and never overlays from original source', () => {
  const document = sourceBackedSavedBuilding()
  document.scenario_inputs = {}
  document.effective.scenario_inputs = {}
  expect(createSavedBuildingPresentation(document).resident.presence).toBe(
    'absent'
  )
  document.scenario_inputs = { resident_count: null }
  document.effective.scenario_inputs = { resident_count: null }
  expect(createSavedBuildingPresentation(document).resident.presence).toBe(
    'unknown'
  )
  document.scenario_inputs = { resident_count: 2 }
  document.effective.scenario_inputs = { resident_count: 2 }
  expect(createSavedBuildingPresentation(document).resident.presence).toBe(
    'provided'
  )
  expect(
    createSavedBuildingPresentation(document).details.find(
      (x) => x.field === 'total_area'
    )?.value
  ).toBeNull()
})

it('keeps completed-renovation answers out of the standalone saved detail', async () => {
  const document = sourceBackedSavedBuilding()
  document.scenario_inputs.renovations = {
    facade: { completed: true },
  }
  renderDetail(document)
  await screen.findByTestId('saved-building-detail')
  expect(
    screen.queryByTestId('energy-saved-renovations')
  ).not.toBeInTheDocument()
})

it('keeps report work history and energy class estimates separate from the certificate', async () => {
  const document = sourceBackedSavedBuilding()
  document.scenario_inputs.renovations = { facade: { completed: true } }
  document.scenario_inputs.personal_energy_class = { grade: 'E', scale: 2018 }
  document.effective.scenario_inputs.personal_energy_class =
    document.scenario_inputs.personal_energy_class
  renderDetail(document, 'en', { context: 'report' })
  const detail = await screen.findByTestId('saved-building-detail')
  expect(detail).toHaveTextContent('Self-reported energy class estimate')
  expect(detail).toHaveTextContent('E (2018)')
  expect(detail).toHaveTextContent('120 m²')
  expect(screen.getByTestId('energy-saved-renovations')).toHaveTextContent(
    'User-reported renovation answers'
  )
  expect(screen.queryByTestId('energy-saved-utilities')).toBeNull()
})
