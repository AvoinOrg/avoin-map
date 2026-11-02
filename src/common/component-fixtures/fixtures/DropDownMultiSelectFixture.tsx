import React from 'react'

import type { ComponentFixture } from '#/common/component-fixtures/types'
import { Box } from '#/common/style/theme'
import DropDownMultiSelect, {
  type DropDownMultiSelectOption,
} from '#/components/common/DropDownMultiSelect'

const noop = () => {}

const multiSelectOptions: DropDownMultiSelectOption[] = [
  {
    value: 'heat',
    label: 'Heat demand',
    leading: (
      <Box
        component="span"
        sx={{
          width: '0.625rem',
          height: '0.625rem',
          borderRadius: '999px',
          backgroundColor: '#e05a47',
        }}
      />
    ),
  },
  {
    value: 'solar',
    label: 'Solar potential',
    leading: (
      <Box
        component="span"
        sx={{
          width: '0.625rem',
          height: '0.625rem',
          borderRadius: '999px',
          backgroundColor: '#f2c94c',
        }}
      />
    ),
    trailing: (
      <Box component="span" sx={{ fontSize: '0.625rem', color: '#5b5b5b' }}>
        12
      </Box>
    ),
  },
  {
    value: 'emissions',
    label: 'Emissions',
    leading: (
      <Box
        component="span"
        sx={{
          width: '0.625rem',
          height: '0.625rem',
          borderRadius: '999px',
          backgroundColor: '#2c8e74',
        }}
      />
    ),
  },
]

const longMultiSelectOptions: DropDownMultiSelectOption[] = Array.from(
  { length: 16 },
  (_, index) => ({
    value: `overflow-layer-${index + 1}`,
    label: `Overflow layer ${String(index + 1).padStart(2, '0')}`,
  })
)

const DropDownMultiSelectFixtureWrapper = ({
  children,
}: {
  children: React.ReactNode
}) => (
  <Box
    sx={{
      width: 360,
      maxWidth: '100%',
      boxSizing: 'border-box',
      minHeight: 220,
      p: 2,
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'flex-start',
    }}
  >
    {children}
  </Box>
)

const GeometryReference = ({ children }: { children: React.ReactNode }) => (
  <Box
    sx={{
      width: 240,
      borderLeft: '1px dashed #2C8E74',
      borderRight: '1px dashed #2C8E74',
    }}
  >
    {children}
  </Box>
)

const InteractiveTags = () => {
  const [value, setValue] = React.useState<string[]>([])
  const [hasOptions, setHasOptions] = React.useState(true)
  return (
    <Box sx={{ width: '100%' }}>
      <DropDownMultiSelect
        label="Renovations"
        value={value}
        options={hasOptions ? longMultiSelectOptions : []}
        ariaLabel="Interactive tags"
        placeholder="Choose renovations"
        onChange={(event) => setValue(event.target.value)}
      />
      <button
        type="button"
        onClick={() => setHasOptions((current) => !current)}
      >
        Toggle available choices
      </button>
    </Box>
  )
}

export const dropDownMultiSelectFixture: ComponentFixture = {
  id: 'drop-down-multi-select',
  label: 'DropDownMultiSelect',
  description: 'Shared multi-select dropdown states.',
  sourceGlobs: [
    'src/components/common/DropDownSelect.tsx',
    'src/components/common/DropDownMultiSelect.tsx',
    'src/public/img/common/tag-dropdown-chevron.svg',
    'src/components/icons/Checkbox.tsx',
    'src/public/img/common/drop-down-multi-select-selected.png',
    'src/components/common/DropDownMultiSelect.test.tsx',
    'src/common/component-fixtures/fixtures/DropDownMultiSelectFixture.tsx',
  ],
  wrapper: DropDownMultiSelectFixtureWrapper,
  states: [
    {
      id: 'interactive',
      label: 'Interactive',
      description: 'Select, deselect, and remove available choices.',
      render: () => <InteractiveTags />,
    },
    {
      id: 'custom-header',
      label: 'Custom header',
      description: 'Custom ReactNode header and hint.',
      render: () => (
        <DropDownMultiSelect
          label={<strong>Label</strong>}
          hint={<em>Custom hint</em>}
          value={['heat']}
          options={multiSelectOptions}
          onChange={noop}
        />
      ),
    },
    {
      id: 'no-header',
      label: 'No header',
      description: 'Optional header suppressed.',
      render: () => (
        <DropDownMultiSelect
          hint={null}
          value={['heat']}
          options={multiSelectOptions}
          onChange={noop}
          ariaLabel="No header"
        />
      ),
    },
    {
      id: 'long-tag',
      label: 'Long tag',
      description: 'A single long translation wraps inside the trigger.',
      render: () => (
        <DropDownMultiSelect
          label="Selected renovation"
          value={['long']}
          options={[
            {
              value: 'long',
              label:
                'A very long translated renovation name with no clipping even when its words need several lines',
            },
          ]}
          onChange={noop}
          ariaLabel="Long tag"
        />
      ),
    },

    {
      id: 'no-options',
      label: 'No options',
      description: 'No choices cannot open even with defaultOpen.',
      render: () => (
        <DropDownMultiSelect
          value={[]}
          options={[]}
          onChange={noop}
          defaultOpen
          ariaLabel="No choices"
        />
      ),
    },
    {
      id: 'wrapping',
      label: 'Wrapping',
      description: 'Many long selected options grow naturally.',
      render: () => (
        <DropDownMultiSelect
          value={longMultiSelectOptions.slice(0, 7).map((o) => o.value)}
          options={longMultiSelectOptions}
          onChange={noop}
          ariaLabel="Wrapping tags"
        />
      ),
    },

    {
      id: 'placeholder',
      label: 'Placeholder',
      description: 'Empty value rendering a muted placeholder.',
      render: () => (
        <DropDownMultiSelect
          value={[]}
          options={multiSelectOptions}
          onChange={noop}
          placeholder="Choose layers"
          ariaLabel="Multi-select placeholder"
        />
      ),
    },
    {
      id: 'open',
      label: 'Open',
      description: 'Open menu with unchecked and checked option indicators.',
      waitFor: 'role=option',
      render: () => (
        <DropDownMultiSelect
          value={['heat']}
          options={multiSelectOptions}
          onChange={noop}
          defaultOpen
          ariaLabel="Open multi-select"
        />
      ),
    },
    {
      id: 'long-list-open',
      label: 'Long list open',
      description: 'Open menu with enough options to require scrolling.',
      waitFor: 'text=Overflow layer 16',
      canvasSx: { minHeight: 420 },
      render: () => (
        <DropDownMultiSelect
          value={['overflow-layer-1']}
          options={longMultiSelectOptions}
          onChange={noop}
          defaultOpen
          ariaLabel="Long multi-select"
        />
      ),
    },
    {
      id: 'selected-one',
      label: 'Selected one',
      description: 'One selected value summarized in the trigger.',
      render: () => (
        <DropDownMultiSelect
          value={['heat']}
          options={multiSelectOptions}
          onChange={noop}
          ariaLabel="One selected multi-select"
        />
      ),
    },
    {
      id: 'selected-multiple',
      label: 'Selected multiple',
      description: 'Multiple selected values summarized in the trigger.',
      render: () => (
        <DropDownMultiSelect
          value={['heat', 'solar']}
          options={multiSelectOptions}
          onChange={noop}
          ariaLabel="Multiple selected multi-select"
        />
      ),
    },
    {
      id: 'negative-margins',
      label: 'Negative margins',
      description:
        'Opt-in pill overflow with selected text and arrow aligned to reference edges.',
      render: () => (
        <GeometryReference>
          <DropDownMultiSelect
            value={['heat', 'solar']}
            options={multiSelectOptions}
            onChange={noop}
            ariaLabel="Negative margin multi-select"
            applyNegativeMargins
          />
        </GeometryReference>
      ),
    },
    {
      id: 'custom-option-content',
      label: 'Custom option content',
      description: 'Open menu using a custom option renderer.',
      render: () => (
        <DropDownMultiSelect
          value={['solar']}
          options={multiSelectOptions}
          onChange={noop}
          defaultOpen
          ariaLabel="Custom option multi-select"
          renderOptionContent={(option, selected) => (
            <Box
              sx={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
                fontSize: '0.75rem',
              }}
            >
              <Box component="span">{option.label}</Box>
              <Box
                component="span"
                sx={{
                  color: selected ? 'secondary.dark' : '#5b5b5b',
                  fontWeight: selected ? 700 : 400,
                }}
              >
                {selected ? 'selected' : 'available'}
              </Box>
            </Box>
          )}
        />
      ),
    },
    {
      id: 'disabled',
      label: 'Disabled',
      description: 'Disabled trigger with selected value.',
      render: () => (
        <DropDownMultiSelect
          value={['emissions']}
          options={multiSelectOptions}
          onChange={noop}
          disabled
          ariaLabel="Disabled multi-select"
        />
      ),
    },
  ],
}
