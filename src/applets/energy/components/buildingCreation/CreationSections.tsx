import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import { useTranslate } from '@tolgee/react'
import { useCreationDraft } from 'applets/energy/common/buildingCreation/CreationProvider'
import {
  SECTION_IDS,
  type SectionId,
} from 'applets/energy/common/buildingCreation/fields'
import { sectionStatus } from 'applets/energy/common/buildingCreation/controller'

export const CreationCopy = ({ name }: { name: string }) => (
  <TText ns="energiakartta" keyName={`creation.${name}`} />
)
export const CreationSections = ({
  buildingKey,
  active,
  onSelect,
  onBack,
  onCancel,
}: {
  buildingKey: string
  active: SectionId | null
  onSelect: (id: SectionId) => void
  onBack: () => void
  onCancel: () => void
}) => {
  const { controller, draft } = useCreationDraft(buildingKey)
  const { t } = useTranslate('energiakartta')
  const registration = active ? controller?.registration(active) : null
  const Render = registration?.available ? registration.render : null
  return (
    <>
      <Box component="p" sx={{ mx: '1rem', mt: '1.5rem', mb: '2rem' }}>
        <CreationCopy name="sections_intro" />
      </Box>
      <Box
        component="nav"
        aria-label={t('creation.sections')}
        sx={{
          display: 'flex',
          flexDirection: active ? 'row' : 'column',
          gap: active ? 1 : '1.5rem',
          flexWrap: 'wrap',
          mt: 0,
          mb: '1.5rem',
        }}
      >
        {SECTION_IDS.map((id, index) => {
          const status = draft
            ? sectionStatus(draft, controller?.registration(id))
            : null
          return (
            <Box
              key={id}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.625rem',
                minWidth: 0,
              }}
            >
              <Button
                aria-label={`${index + 1}. ${t(`creation.section.${id}`)}`}
                aria-current={id === active ? 'step' : undefined}
                disabled={!status?.available}
                onClick={() => onSelect(id)}
                sx={{
                  minWidth: 26,
                  width: 26,
                  height: 26,
                  p: 0,
                  fontSize: '1rem',
                  bgcolor: id === active ? '#b9d8b8' : '#fff',
                  borderRadius: '50%',
                  '&:disabled, &[data-disabled]': {
                    opacity: 1,
                    bgcolor: '#fff',
                    color: '#777',
                  },
                }}
              >
                {index + 1}
              </Button>
              {!active && (
                <Box sx={{ flex: 1 }}>
                  <CreationCopy name={`section.${id}`} />
                  <Box
                    component="span"
                    sx={{
                      display: 'block',
                      fontSize: '0.55rem',
                      color: '#555',
                    }}
                  >
                    <CreationCopy
                      name={
                        !status?.available
                          ? 'unavailable'
                          : status.saved
                            ? 'saved'
                            : status.dirty
                              ? 'unsaved'
                              : 'incomplete'
                      }
                    />
                  </Box>
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
      {Render && (
        <>
          <Box component="h2" tabIndex={-1} sx={{ fontSize: '1rem' }}>
            <CreationCopy name={`section.${active}`} />
          </Box>
          <Render
            buildingKey={buildingKey}
            sectionId={active!}
            onBack={onBack}
            onCancel={onCancel}
          />
          <Button onClick={onBack}>
            <CreationCopy name="back" />
          </Button>
          <Button onClick={onCancel}>
            <CreationCopy name="cancel" />
          </Button>
        </>
      )}
      {!active && (
        <Button
          disabled={
            !SECTION_IDS.some((id) => controller?.registration(id)?.available)
          }
          onClick={() => {
            const first = SECTION_IDS.find(
              (id) => controller?.registration(id)?.available
            )
            if (first) onSelect(first)
          }}
          sx={{ my: '2.5rem', width: '100%' }}
        >
          <CreationCopy name="enter_form" />
        </Button>
      )}
    </>
  )
}
