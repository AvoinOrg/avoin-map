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
  numberedOnly = false,
}: {
  numberedOnly?: boolean
  buildingKey: string
  active: SectionId | null
  onSelect: (id: SectionId) => void
}) => {
  const { controller, draft } = useCreationDraft(buildingKey)
  const { t } = useTranslate('energiakartta')
  return (
    <>
      {!numberedOnly && (
        <Box component="p" sx={{ mx: '1rem', mt: '1.5rem', mb: '2rem' }}>
          <CreationCopy name="sections_intro" />
        </Box>
      )}
      <Box
        component="nav"
        aria-label={t('creation.sections')}
        sx={{
          display: 'flex',
          flexDirection: numberedOnly ? 'row' : 'column',
          gap: numberedOnly ? 1 : '1.5rem',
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
                  width: numberedOnly ? 40 : 26,
                  height: numberedOnly ? 40 : 26,
                  p: 0,
                  fontSize: '1rem',
                  bgcolor: id === active ? '#075cff' : '#ddd',
                  color: id === active ? '#fff' : '#555',
                  borderRadius: '50%',
                  '&:disabled, &[data-disabled]': {
                    opacity: 1,
                    bgcolor: numberedOnly ? '#ddd' : '#fff',
                    color: '#777',
                  },
                }}
              >
                {index + 1}
              </Button>
              {!numberedOnly && (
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
                              : 'not_saved'
                      }
                    />
                    {status?.completion && (
                      <Box>
                        <TText
                          ns="energiakartta"
                          keyName={`property.completion.${status.completion.completeness}`}
                        />
                      </Box>
                    )}
                  </Box>
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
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
