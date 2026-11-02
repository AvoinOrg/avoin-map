import React from 'react'
import { Tolgee, TolgeeProvider } from '@tolgee/react'
import sharedEn from '@i18n/avoin-map/en.json'
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import { AppThemeProvider } from '#/common/style/theme'
import {
  SHARED_CONTROL_BORDER_RADIUS,
  SHARED_PILL_HORIZONTAL_CONTENT_INSET,
} from '#/common/style/theme/constants'
import DropDownMultiSelect, {
  type DropDownMultiSelectOption,
} from '#/components/common/DropDownMultiSelect'

const renderWithTheme = (ui: React.ReactElement) => {
  const staticData = { 'en:avoin-map': sharedEn }
  const tolgee = Tolgee().init({
    language: 'en',
    defaultNs: 'avoin-map',
    staticData,
  })
  return render(ui, {
    wrapper: ({ children }) => (
      <TolgeeProvider tolgee={tolgee} ssr={{ language: 'en', staticData }}>
        <AppThemeProvider>{children}</AppThemeProvider>
      </TolgeeProvider>
    ),
  })
}

const options: DropDownMultiSelectOption[] = [
  { value: 'heat', label: 'Heat demand' },
  { value: 'solar', label: 'Solar potential' },
  { value: 'emissions', label: 'Emissions' },
]

describe('DropDownMultiSelect', () => {
  it('passes a compatibility event with the next selected values', async () => {
    const handleChange = jest.fn()

    renderWithTheme(
      <DropDownMultiSelect
        value={['heat']}
        options={options}
        onChange={handleChange}
        ariaLabel="Layer filters"
      />
    )

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Layer filters' }))
    const option = await screen.findByRole('option', {
      name: 'Solar potential',
    })

    fireEvent.mouseMove(option)
    fireEvent.click(option)

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith(
        expect.objectContaining({
          target: { value: ['heat', 'solar'] },
        })
      )
    })
  })

  it('opens the option list from a normal trigger click', async () => {
    renderWithTheme(
      <DropDownMultiSelect
        value={[]}
        options={options}
        onChange={() => {}}
        ariaLabel="Clickable layer filters"
      />
    )

    fireEvent.click(
      screen.getByRole('combobox', { name: 'Clickable layer filters' })
    )

    expect(
      await screen.findByRole('option', { name: 'Heat demand' })
    ).toBeVisible()
  })

  it('closes the option list from an open trigger click', async () => {
    renderWithTheme(
      <DropDownMultiSelect
        value={[]}
        options={options}
        onChange={() => {}}
        ariaLabel="Closable layer filters"
        defaultOpen
      />
    )

    const trigger = screen.getByRole('combobox', {
      name: 'Closable layer filters',
    })

    expect(
      await screen.findByRole('option', { name: 'Heat demand' })
    ).toBeVisible()

    fireEvent.click(trigger)

    await waitFor(() => {
      expect(trigger.getAttribute('aria-expanded')).toBe('false')
    })
  })

  it('uses the shared seamless outline element', () => {
    renderWithTheme(
      <DropDownMultiSelect
        value={[]}
        options={options}
        onChange={() => {}}
        ariaLabel="Outlined layer filters"
      />
    )

    const trigger = screen.getByRole('combobox', {
      name: 'Outlined layer filters',
    })
    const outline = trigger.querySelector('.MuiOutlinedInput-notchedOutline')

    expect(trigger).toHaveStyle({
      borderRadius: '10px',
    })
    expect(outline?.tagName).toBe('SPAN')
    expect(outline).toHaveStyle({
      borderRadius: '10px',
    })
    expect(outline?.querySelector('legend')).toBeNull()
  })

  it('shares arrow inset and opt-in geometry with the single select', () => {
    renderWithTheme(
      <>
        <DropDownMultiSelect
          value={['heat']}
          options={options}
          onChange={() => {}}
          ariaLabel="Default multi geometry"
        />
        <DropDownMultiSelect
          value={['heat']}
          options={options}
          onChange={() => {}}
          ariaLabel="Negative multi geometry"
          applyNegativeMargins
        />
        <DropDownMultiSelect
          value={['heat']}
          options={options}
          onChange={() => {}}
          ariaLabel="Overridden multi geometry"
          applyNegativeMargins
          selectSx={{ mx: '-0.25rem', width: '75%' }}
        />
      </>
    )

    const defaultTrigger = screen.getByRole('combobox', {
      name: 'Default multi geometry',
    })
    const negativeTrigger = screen.getByRole('combobox', {
      name: 'Negative multi geometry',
    })
    const overriddenTrigger = screen.getByRole('combobox', {
      name: 'Overridden multi geometry',
    })

    expect(defaultTrigger).toHaveStyle({ margin: '0px', width: '100%' })
    expect(defaultTrigger.querySelector('[data-slot="icon"]')).toHaveStyle({
      right: SHARED_PILL_HORIZONTAL_CONTENT_INSET,
    })
    expect(negativeTrigger).toHaveStyle({
      marginLeft: '-1rem',
      marginRight: '-1rem',
      width: 'calc(100% + 2rem)',
    })
    expect(overriddenTrigger).toHaveStyle({
      marginLeft: '-0.25rem',
      marginRight: '-0.25rem',
      width: '75%',
    })
  })

  it('marks selected options in the open list', async () => {
    renderWithTheme(
      <DropDownMultiSelect
        value={['emissions']}
        options={options}
        onChange={() => {}}
        ariaLabel="Selected layer filters"
        defaultOpen
      />
    )

    const selectedOption = await screen.findByRole('option', {
      name: 'Emissions',
    })

    expect(selectedOption.getAttribute('aria-selected')).toBe('true')
  })

  it('clips the rounded popup while the list owns scrolling', async () => {
    renderWithTheme(
      <DropDownMultiSelect
        value={[]}
        options={options}
        onChange={() => {}}
        ariaLabel="Scrollable layer filters"
        defaultOpen
      />
    )

    const option = await screen.findByRole('option', { name: 'Heat demand' })
    const popup = document.querySelector('[data-slot="popup"]')
    const list = document.querySelector('[data-slot="list"]')

    expect(popup).toHaveStyle({
      borderRadius: SHARED_CONTROL_BORDER_RADIUS,
      overflow: 'hidden',
    })
    expect(list).toHaveStyle({
      maxHeight: 'min(18rem, calc(100vh - 2rem))',
      overflowY: 'auto',
    })
    expect(list?.parentElement).toBe(popup)
    expect(option.parentElement).toBe(list)
  })

  it('does not render selected checkmarks for unchecked options', async () => {
    renderWithTheme(
      <DropDownMultiSelect
        value={[]}
        options={options}
        onChange={() => {}}
        ariaLabel="Empty layer filters"
        defaultOpen
      />
    )

    const uncheckedOption = await screen.findByRole('option', {
      name: 'Heat demand',
    })

    expect(uncheckedOption).toHaveTextContent('Heat demand')
    expect(uncheckedOption).not.toHaveTextContent('✔')
    expect(uncheckedOption.getAttribute('aria-selected')).toBe('false')
  })

  it('renders the selected asset separately from unchecked option geometry', async () => {
    renderWithTheme(
      <DropDownMultiSelect
        value={['heat']}
        options={options}
        onChange={() => {}}
        ariaLabel="Icon layer filters"
        defaultOpen
      />
    )

    const selectedOption = await screen.findByRole('option', {
      name: 'Heat demand',
    })
    const uncheckedOption = await screen.findByRole('option', {
      name: 'Solar potential',
    })
    const selectedIndicator = selectedOption.querySelector(
      '[data-slot="selected-option-indicator"]'
    )
    const uncheckedIndicator = uncheckedOption.querySelector(
      '[data-slot="unselected-option-indicator"]'
    )

    expect(selectedOption).toHaveAttribute('aria-selected', 'true')
    expect(selectedIndicator?.tagName).toBe('IMG')
    expect(selectedIndicator).toHaveAttribute(
      'src',
      '/files/img/common/drop-down-multi-select-selected.png'
    )
    expect(selectedIndicator).toHaveAttribute('alt', '')
    expect(selectedIndicator).toHaveStyle({
      width: '1.5rem',
      height: '1.5rem',
      display: 'block',
      objectFit: 'contain',
    })
    expect(
      selectedOption.querySelector('[data-slot="unselected-option-indicator"]')
    ).not.toBeInTheDocument()

    expect(uncheckedOption).toHaveAttribute('aria-selected', 'false')
    expect(uncheckedIndicator?.tagName).toBe('svg')
    expect(uncheckedIndicator).toHaveAttribute('viewBox', '0 0 24 24')
    expect(uncheckedIndicator).toHaveStyle({
      width: '1.5rem',
      height: '1.5rem',
      display: 'block',
    })
    expect(
      uncheckedOption.querySelector('[data-slot="selected-option-indicator"]')
    ).not.toBeInTheDocument()
  })

  it('keeps custom option content as a full default-markup escape hatch', async () => {
    const renderOptionContent = jest.fn(
      (option: DropDownMultiSelectOption, selected: boolean) => (
        <span data-slot="custom-option-content">
          {option.label}: {selected ? 'selected' : 'available'}
        </span>
      )
    )

    renderWithTheme(
      <DropDownMultiSelect
        value={['heat']}
        options={options}
        onChange={() => {}}
        ariaLabel="Custom option layer filters"
        renderOptionContent={renderOptionContent}
        defaultOpen
      />
    )

    const selectedOption = await screen.findByRole('option', {
      name: 'Heat demand',
    })
    const uncheckedOption = await screen.findByRole('option', {
      name: 'Solar potential',
    })

    expect(selectedOption).toHaveAttribute('aria-selected', 'true')
    expect(selectedOption).toHaveTextContent('Heat demand: selected')
    expect(uncheckedOption).toHaveAttribute('aria-selected', 'false')
    expect(uncheckedOption).toHaveTextContent('Solar potential: available')
    expect(renderOptionContent).toHaveBeenCalledWith(options[0], true)
    expect(renderOptionContent).toHaveBeenCalledWith(options[1], false)
    expect(
      document.querySelector('[data-slot="selected-option-indicator"]')
    ).not.toBeInTheDocument()
    expect(
      document.querySelector('[data-slot="unselected-option-indicator"]')
    ).not.toBeInTheDocument()
  })

  it('supports keyboard navigation and selection from the trigger', async () => {
    const handleChange = jest.fn()

    renderWithTheme(
      <DropDownMultiSelect
        value={['heat']}
        options={options}
        onChange={handleChange}
        ariaLabel="Keyboard layer filters"
      />
    )

    const trigger = screen.getByRole('combobox', {
      name: 'Keyboard layer filters',
    })

    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const selectedOption = await screen.findByRole('option', {
      name: 'Heat demand',
    })

    fireEvent.keyDown(selectedOption, { key: 'ArrowDown' })
    const nextOption = screen.getByRole('option', { name: 'Solar potential' })
    fireEvent.keyDown(nextOption, { key: 'Enter' })

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith(
        expect.objectContaining({
          target: { value: ['heat', 'solar'] },
        })
      )
    })
  })
})

test('connects trigger description and invalid state while options are portaled', async () => {
  renderWithTheme(
    <>
      <p id="heat-description">
        Annual useful space heating excluding hot water
      </p>
      <DropDownMultiSelect
        value={[]}
        options={options}
        onChange={() => {}}
        ariaLabel="Heating sources"
        ariaDescribedby="heat-description"
        ariaInvalid
        id="heat-control"
      />
    </>
  )
  const control = screen.getByRole('combobox', { name: 'Heating sources' })
  expect(control).toHaveAttribute('id', 'heat-control')
  expect(control).toHaveAccessibleDescription(
    'Annual useful space heating excluding hot water You can select several'
  )
  expect(control).toHaveAttribute('aria-invalid', 'true')
  fireEvent.click(control)
  expect(
    await screen.findByRole('option', { name: 'Heat demand' })
  ).toBeVisible()
  expect(control).toHaveAccessibleDescription(
    'Annual useful space heating excluding hot water You can select several'
  )
})

describe('tag dropdown states', () => {
  it.each([{ defaultOpen: true }, { open: true }, {}])(
    'does not open without choices (%j)',
    async (openProps) => {
      const onChange = jest.fn()
      renderWithTheme(
        <DropDownMultiSelect
          {...openProps}
          label="No choices"
          value={[]}
          options={[]}
          onChange={onChange}
        />
      )
      const trigger = screen.getByRole('combobox', { name: 'No choices' })
      expect(trigger).toBeDisabled()
      fireEvent.click(trigger)
      fireEvent.keyDown(trigger, { key: 'ArrowDown' })
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(onChange).not.toHaveBeenCalled()
    }
  )

  it('associates independent labels and hints and preserves explicit accessibility props', () => {
    renderWithTheme(
      <>
        <span id="outside-description">Existing description</span>
        <DropDownMultiSelect
          label="Scenario A"
          value={[]}
          options={options}
          onChange={() => {}}
        />
        <DropDownMultiSelect
          label="Scenario B"
          hint="Custom hint"
          ariaLabel="Explicit B"
          ariaDescribedby="outside-description"
          value={[]}
          options={options}
          onChange={() => {}}
        />
        <DropDownMultiSelect
          ariaLabel="No header"
          hint={null}
          value={[]}
          options={options}
          onChange={() => {}}
        />
      </>
    )
    const a = screen.getByRole('combobox', { name: 'Scenario A' })
    const b = screen.getByRole('combobox', { name: 'Explicit B' })
    expect(a).toHaveAccessibleDescription('You can select several')
    expect(b).toHaveAccessibleDescription('Existing description Custom hint')
    expect(a.getAttribute('aria-describedby')).not.toBe(
      b.getAttribute('aria-describedby')
    )
    expect(
      screen.getByRole('combobox', { name: 'No header' })
    ).not.toHaveAttribute('aria-describedby')
  })

  it('hides an open popup when its options disappear and does not change selection', async () => {
    const onChange = jest.fn()
    const onOpenChange = jest.fn()
    const props = {
      value: ['heat'],
      onChange,
      onOpenChange,
      ariaLabel: 'Changing options',
      hint: null,
    }
    const view = renderWithTheme(
      <DropDownMultiSelect {...props} options={options} open />
    )
    expect(
      await screen.findByRole('option', { name: 'Heat demand' })
    ).toBeVisible()
    view.rerender(<DropDownMultiSelect {...props} options={[]} open />)
    expect(screen.getByRole('combobox')).toBeDisabled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('renders ReactNode labels as tags and respects a custom selected renderer', () => {
    renderWithTheme(
      <>
        <DropDownMultiSelect
          ariaLabel="Tags"
          hint={null}
          value={['node']}
          options={[{ value: 'node', label: <strong>Node label</strong> }]}
          onChange={() => {}}
        />
        <DropDownMultiSelect
          ariaLabel="Custom value"
          hint={null}
          value={['heat']}
          options={options}
          onChange={() => {}}
          renderValue={() => <em>Custom chip</em>}
        />
      </>
    )
    expect(
      screen
        .getByRole('combobox', { name: 'Tags' })
        .querySelector('[data-slot="selected-tag"] strong')
    ).toHaveTextContent('Node label')
    expect(
      screen
        .getByRole('combobox', { name: 'Custom value' })
        .querySelector('[data-slot="selected-tag"]')
    ).toBeNull()
    expect(screen.getByText('Custom chip')).toBeInTheDocument()
  })

  it('allows deselecting the final selected option', async () => {
    const onChange = jest.fn()
    renderWithTheme(
      <DropDownMultiSelect
        ariaLabel="All selected"
        hint={null}
        value={['heat']}
        options={[options[0]]}
        onChange={onChange}
        defaultOpen
      />
    )
    const option = await screen.findByRole('option', { name: 'Heat demand' })
    fireEvent.mouseMove(option)
    fireEvent.click(option)
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ target: { value: [] } })
    )
  })
})
