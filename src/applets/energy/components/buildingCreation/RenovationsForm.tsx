import { useEffect, useRef } from 'react'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import SwitchWithLabel from '#/components/common/SwitchWithLabel'
import TextFieldWithLabel from '#/components/common/TextFieldWithLabel'
import TText from '#/components/common/TText'
import { useCreationSection } from 'applets/energy/common/buildingCreation/CreationProvider'
import {
  RENOVATIONS_PATH,
  RENOVATION_CATEGORIES,
  changeRenovationCompleted,
  changeRenovationDetail,
  invalidRenovationControls,
  parseRenovationInput,
  renovationCompleted,
  renovationControl,
  renovationDetail,
  type RenovationCategory,
  type RenovationDetail,
} from 'applets/energy/common/buildingCreation/renovations/model'
import { formatPersonalNumber } from 'applets/energy/common/savedBuildings/personalValue'
import { CreationCopy } from './CreationSections'
import { RenovationsCopy } from './RenovationsCopy'

const detailNames: readonly RenovationDetail[] = [
  'added_insulation_thickness_mm',
  'execution_year',
]

export const RenovationsForm = ({
  buildingKey,
  onBack,
  onCancel,
}: {
  buildingKey: string
  onBack: () => void
  onCancel: () => void
}) => {
  const { t } = useTranslate('energiakartta')
  const { controller, draft, status, buffer, save, reset } = useCreationSection(
    { key: buildingKey, section: 'renovations' }
  )
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    heading.current?.focus()
    if (controller) void controller.loadBaseline(buildingKey)
  }, [buildingKey, controller])
  if (!controller || !draft || !status) return null
  const awaitingBaseline = draft.baselineStatus === 'loading'
  const renovations = draft.values[RENOVATIONS_PATH]
  const invalid = status.errors.includes(RENOVATIONS_PATH)
    ? invalidRenovationControls(renovations)
    : []
  const setCompleted = (
    category: RenovationCategory,
    value: boolean | null | undefined
  ) => {
    if (awaitingBaseline) return
    const next = changeRenovationCompleted({
      renovations,
      category,
      value,
    })
    controller.editSection({
      key: buildingKey,
      section: 'renovations',
      intent: Object.keys(next).length
        ? { set: { [RENOVATIONS_PATH]: next } }
        : { unset: [RENOVATIONS_PATH] },
      preserveControls:
        renovationCompleted(next, 'top_floor_insulation') === true,
    })
  }
  const detail = (name: RenovationDetail) => {
    const control = renovationControl(name)
    const value = renovationDetail(renovations, name)
    const raw = draft.buffers?.[control]
    const error =
      !!raw?.invalid ||
      invalid.includes(control) ||
      draft.error?.controls.includes(control) ||
      (!draft.error?.controls.length &&
        draft.error?.fields.includes(RENOVATIONS_PATH))
    const year = name === 'execution_year'
    return (
      <TextFieldWithLabel
        key={control}
        id={`energy-renovations-${name}`}
        label={<RenovationsCopy name={`field.${name}`} />}
        value={raw?.raw ?? (value == null ? '' : formatPersonalNumber(value))}
        placeholder={year ? '2025' : '230'}
        inputMode={year ? 'numeric' : 'decimal'}
        disabled={awaitingBaseline}
        onChange={(event) => {
          if (awaitingBaseline) return
          const raw = event.target.value
          const parsed = parseRenovationInput({ detail: name, raw })
          buffer({
            path: RENOVATIONS_PATH,
            control,
            raw,
            value:
              parsed === undefined
                ? undefined
                : changeRenovationDetail({
                    renovations,
                    detail: name,
                    value: parsed,
                  }),
          })
        }}
        error={error}
        helperText={
          error ? (
            <RenovationsCopy name={`error.${year ? 'year' : 'thickness'}`} />
          ) : undefined
        }
        trailing={<RenovationsCopy name={`unit.${year ? 'year' : 'mm'}`} />}
        labelSx={{
          px: 0,
          fontSize: 11,
          lineHeight: '16px',
          letterSpacing: '0.8px',
          mb: 1,
        }}
        textFieldSx={{ fontSize: 11, minHeight: 28 }}
        sx={{ mb: 3 }}
      />
    )
  }
  return (
    <Box
      component="form"
      ref={form}
      data-testid="energy-renovations-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (status.canSave) void save()
        else
          form.current
            ?.querySelector<HTMLElement>('[aria-invalid="true"]')
            ?.focus()
      }}
      sx={{
        bgcolor: '#f4f4f4',
        minHeight: '100%',
        boxSizing: 'border-box',
        fontSize: 11,
        lineHeight: '16px',
        letterSpacing: '0.8px',
        pb: { mobile: 4, desktop: 10 },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 1,
          position: 'sticky',
          top: 0,
          zIndex: 1,
          bgcolor: '#f4f4f4',
          px: 3,
          py: 2,
          borderBottom: '1px solid #ddd',
        }}
      >
        <Button type="button" onClick={onBack}>
          <CreationCopy name="back" />
        </Button>
        <Button type="button" onClick={onCancel}>
          <CreationCopy name="cancel" />
        </Button>
      </Box>
      <Box
        sx={{
          width: 'calc(100% - 48px)',
          maxWidth: 272,
          mx: 'auto',
          boxSizing: 'border-box',
        }}
      >
        <Box
          component="h2"
          ref={heading}
          tabIndex={-1}
          sx={{
            fontSize: 12,
            lineHeight: '18px',
            letterSpacing: '1.2px',
            fontWeight: 400,
            color: '#075cff',
            textTransform: 'uppercase',
            mt: 4,
            mb: 3,
            pb: 1,
            borderBottom: '1px dotted #aaa',
            '&:focus': { outline: 'none' },
          }}
        >
          <CreationCopy name="section.renovations" />
        </Box>
        <Box role="status" aria-live="polite" sx={{ mb: 3 }}>
          <CreationCopy
            name={
              draft.mutation === 'pending'
                ? 'saving'
                : status.complete
                  ? 'saved'
                  : status.dirty
                    ? 'unsaved'
                    : 'not_saved'
            }
          />{' '}
          ·{' '}
          <TText
            ns="energiakartta"
            keyName={`property.completion.${status.completion?.completeness ?? 'unavailable'}`}
          />
        </Box>
        <Box component="p">
          <RenovationsCopy name="help" />
        </Box>
        <Box component="p" sx={{ color: '#555', mb: 4 }}>
          <RenovationsCopy name="state_help" />
        </Box>
        <fieldset
          disabled={awaitingBaseline}
          style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
        >
          <legend
            style={{
              position: 'absolute',
              width: 1,
              height: 1,
              overflow: 'hidden',
            }}
          >
            {t('renovations.title')}
          </legend>
          {RENOVATION_CATEGORIES.map((category) => {
            const completed = renovationCompleted(renovations, category)
            const stateId = `renovation-state-${category}`
            const label = t(`renovations.category.${category}`)
            return (
              <Box key={category} sx={{ my: 3 }}>
                <SwitchWithLabel
                  checked={completed === true}
                  onChange={(_event, checked) =>
                    setCompleted(category, checked)
                  }
                  ariaLabel={label}
                  inputProps={{ 'aria-describedby': stateId }}
                  labelSx={{ fontSize: 11 }}
                  sx={{ gap: 1.5 }}
                  controlSx={{
                    transform: 'scale(0.75)',
                    transformOrigin: 'left center',
                    mr: -1,
                  }}
                >
                  <RenovationsCopy name={`category.${category}`} />
                </SwitchWithLabel>
                <Box id={stateId} sx={{ mt: 0.5, ml: 5.5, color: '#555' }}>
                  <RenovationsCopy
                    name={`state.${
                      completed === undefined
                        ? 'unanswered'
                        : completed === null
                          ? 'unknown'
                          : completed
                            ? 'completed'
                            : 'no_work'
                    }`}
                  />
                </Box>
                <Box
                  sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 0.5 }}
                >
                  {(['no_work', 'unknown', 'clear'] as const).map((action) => (
                    <Button
                      key={action}
                      type="button"
                      aria-label={`${label}: ${t(`renovations.action.${action}`)}`}
                      aria-pressed={
                        action === 'no_work'
                          ? completed === false
                          : action === 'unknown'
                            ? completed === null
                            : completed === undefined
                      }
                      onClick={() =>
                        setCompleted(
                          category,
                          action === 'no_work'
                            ? false
                            : action === 'unknown'
                              ? null
                              : undefined
                        )
                      }
                      sx={{ fontSize: 10 }}
                    >
                      <RenovationsCopy name={`action.${action}`} />
                    </Button>
                  ))}
                </Box>
                {category === 'top_floor_insulation' && completed === true && (
                  <Box
                    sx={{
                      bgcolor: '#e6efff',
                      borderRadius: '1rem',
                      p: 2,
                      mt: 2,
                    }}
                  >
                    <Box component="p" sx={{ mt: 0, mb: 3 }}>
                      <RenovationsCopy name="detail_help" />
                    </Box>
                    {detailNames.map(detail)}
                  </Box>
                )}
              </Box>
            )
          })}
        </fieldset>
        {draft.baselineStatus === 'loading' && (
          <Box role="status">
            <TText ns="energiakartta" keyName="saved_building.loading" />
          </Box>
        )}
        {draft.error &&
          !['conflict', 'outcome-unknown'].includes(draft.mutation) && (
            <Box role="alert" sx={{ color: '#b32121', my: 2 }}>
              <CreationCopy name={`error.${draft.error.kind}`} />
              {draft.baselineStatus === 'unavailable' && (
                <Button
                  type="button"
                  onClick={() => void controller.loadBaseline(buildingKey)}
                >
                  <CreationCopy name="retry" />
                </Button>
              )}
            </Box>
          )}
        <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap', mt: 5 }}>
          <Button
            type="button"
            variant="outlined"
            onClick={() => {
              if (!awaitingBaseline) reset()
            }}
            disabled={awaitingBaseline}
            sx={{ minHeight: 28, fontSize: 10, letterSpacing: '1px' }}
          >
            <RenovationsCopy name="reset" />
          </Button>
          <Button
            type="submit"
            disabled={!status.canSave}
            variant="contained"
            sx={{
              minHeight: 28,
              fontSize: 10,
              letterSpacing: '1px',
              bgcolor: '#bce9b4',
              color: '#111',
            }}
          >
            <TText ns="energiakartta" keyName="property.save" />
          </Button>
        </Box>
      </Box>
    </Box>
  )
}
