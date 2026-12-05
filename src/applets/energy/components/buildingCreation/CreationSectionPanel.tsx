import { Box } from '#/common/style/theme'
import type { SectionRegistration } from 'applets/energy/common/buildingCreation/controller'
import type { SectionId } from 'applets/energy/common/buildingCreation/fields'
import { CreationRecovery } from './CreationRecovery'
import { CreationSections } from './CreationSections'

export const CreationSectionPanel = ({
  buildingKey,
  active,
  form: Form,
  focusResidents,
  onBack,
  onCancel,
  onSelect,
  fitsBesideSidebar,
}: {
  buildingKey: string
  active: SectionId
  form: SectionRegistration['render']
  focusResidents?: boolean
  onBack: () => void
  onCancel: () => void
  onSelect: (id: SectionId) => void
  fitsBesideSidebar: boolean
}) => (
  <>
    <Form
      key={buildingKey}
      buildingKey={buildingKey}
      sectionId={active}
      focusResidents={focusResidents}
      onBack={onBack}
      onCancel={onCancel}
    />
    <Box sx={{ px: 3, bgcolor: '#f4f4f4' }}>
      <CreationRecovery buildingKey={buildingKey} />
    </Box>
    {!fitsBesideSidebar && (
      <Box sx={{ bgcolor: '#f4f4f4', px: 4, pb: 8 }}>
        <CreationSections
          numberedOnly
          buildingKey={buildingKey}
          active={active}
          onSelect={onSelect}
        />
      </Box>
    )}
  </>
)
