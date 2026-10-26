import React from 'react'
import type { ComponentFixture } from '#/common/component-fixtures/types'
import { Box } from '#/common/style/theme'
import SavedBuildingDetailView from 'applets/energy/components/SavedBuildingDetailView'
import {
  sourceBackedSavedBuilding,
  historicalSavedBuilding,
} from 'applets/energy/common/savedBuildings/__fixtures__/documents'

export const energySavedBuildingDetailFixture: ComponentFixture = {
  id: 'energy-saved-building-detail',
  label: 'Energy saved building detail',
  locale: 'en',
  sourceGlobs: [
    'src/applets/energy/components/SavedBuildingDetailView.tsx',
    'src/applets/energy/common/savedBuildings/presentation.ts',
  ],
  states: [
    {
      id: 'source-backed',
      label: 'Source and personal values',
      render: () => (
        <Box sx={{ width: '100%', maxWidth: 480 }}>
          <SavedBuildingDetailView document={sourceBackedSavedBuilding()} />
        </Box>
      ),
    },
    {
      id: 'historical',
      label: 'Source unavailable',
      render: () => (
        <Box sx={{ width: '100%', maxWidth: 480 }}>
          <SavedBuildingDetailView document={historicalSavedBuilding()} />
        </Box>
      ),
    },
  ],
}
