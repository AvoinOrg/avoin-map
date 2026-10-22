import React from 'react'

import type { ComponentFixture } from '#/common/component-fixtures/types'
import { Box, toSxArray } from '#/common/style/theme'
import { ButtonBase } from '#/components/common/Button'
import EditableText from '#/components/common/EditableText'
import { Folder } from '#/components/common/Folder'
import IconTextButton from '#/components/common/IconTextButton'
import SavedItemListItem from '#/components/common/SavedItem/SavedItemListItem'
import SavedItemListItemLoading from '#/components/common/SavedItem/SavedItemListItemLoading'
import { Info, Warning } from '#/components/icons'

const BuildingIcon = () => (
  <img src="/files/img/common/saved-items/building.svg" width="10.054" height="12" alt="" />
)

const BuildingRow = ({
  highlighted = false,
  muted = false,
  incomplete = false,
  long = false,
}: {
  highlighted?: boolean
  muted?: boolean
  incomplete?: boolean
  long?: boolean
}) => {
  const [activations, setActivations] = React.useState(0)
  const title = long
    ? 'Taloyhtiö Pitkän rantakadun aurinkoinen kortteli, Osoitetiedot 123, 00000 SUVELA'
    : 'Osoitetiedot 123, 00000 SUVELA'

  return (
    <>
      <SavedItemListItem
        title={title}
        secondaryContent={long ? 'ID: 12-14-82-00-A-1234567890123456789012345678901234567890' : 'ID: 12 14 82 00 A'}
        leadingIcon={<BuildingIcon />}
        highlighted={highlighted}
        status={incomplete ? {
          content: 'Energiankulutuslomake kesken',
          icon: <Warning sx={{ width: 12, height: 12 }} />,
          color: '#111111',
        } : undefined}
        sx={{
          width: 'calc(100% - 16px)',
          mx: '8px',
          pl: '12px',
          pr: '14px',
          py: '14px',
          gap: '10px',
          opacity: muted ? 0.7 : 1,
          '& [data-slot="saved-item-content"]': {
            gridTemplateColumns: '10.054px minmax(0, 1fr)',
            columnGap: '15.946px',
          },
          '& [data-slot="saved-item-arrow"]': {
            color: '#0D6044',
            '& svg': { width: 12, height: 12 },
          },
        }}
        renderRoot={({ children, sx }) => (
          <ButtonBase
            type="button"
            aria-label={`Open building ${title}`}
            onClick={() => setActivations((count) => count + 1)}
            sx={[
              { border: 0, p: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left', font: 'inherit' },
              ...toSxArray(sx),
            ]}
          >
            {children}
          </ButtonBase>
        )}
      />
      {activations > 0 && <output aria-live="polite">Building opened {activations} times</output>}
    </>
  )
}

const BuildingSummary = () => {
  const [name, setName] = React.useState('Suvelan taloyhtiö')
  const [actions, setActions] = React.useState(0)
  return (
    <Folder height={190} sx={{ px: 2, pt: 3 }}>
      <EditableText
        value={name}
        onChange={(event) => setName(event.target.value)}
        textFieldAriaLabel="Building name"
        editButtonAriaLabel="Edit building name"
        saveButtonAriaLabel="Confirm building name"
        cancelButtonAriaLabel="Cancel building name"
      />
      <Box sx={{ fontSize: '0.625rem', lineHeight: '1rem', my: 1 }}>
        Osoitetiedot 123, 00000 SUVELA<br />ID: 12 14 82 00 A
      </Box>
      <IconTextButton
        icon={<Info />}
        text="Show building details"
        onClick={() => setActions((count) => count + 1)}
      />
      {actions > 0 && <output aria-live="polite">Details opened {actions} times</output>}
    </Folder>
  )
}

export const savedItemFixture: ComponentFixture = {
  id: 'saved-item',
  label: 'Shared saved item',
  description: 'Domain-neutral presentation with Energy-shaped sample content and local actions.',
  sourceGlobs: [
    'src/components/common/SavedItem/SavedItemListItem.tsx',
    'src/components/common/SavedItem/SavedItemListItemLoading.tsx',
    'src/public/img/common/saved-items/*',
    'src/common/component-fixtures/fixtures/SavedItemFixture.tsx',
  ],
  canvasSx: { width: 320, minWidth: 0, p: '20px', bgcolor: '#f4f4f4', border: 0, borderRadius: '20px' },
  wrapper: ({ children }) => (
    <Box sx={{ width: '100%', minWidth: 0 }}>{children}</Box>
  ),
  states: [
    { id: 'building', label: 'Building', render: () => <BuildingRow /> },
    { id: 'highlighted', label: 'Highlighted building', render: () => <BuildingRow highlighted /> },
    { id: 'muted', label: 'Muted activatable building', render: () => <BuildingRow muted /> },
    { id: 'incomplete', label: 'Independent incomplete status', render: () => <BuildingRow incomplete /> },
    { id: 'long-content', label: 'Long name and identifier', render: () => <BuildingRow long incomplete /> },
    { id: 'loading', label: 'Loading row', render: () => <SavedItemListItemLoading /> },
    { id: 'summary', label: 'Building summary composition', render: () => <BuildingSummary /> },
  ],
}
