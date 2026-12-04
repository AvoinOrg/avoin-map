import { useEffect, useRef } from 'react'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TextFieldWithLabel from '#/components/common/TextFieldWithLabel'
import { FieldStatus } from '#/components/common/FieldStatus'
import TText from '#/components/common/TText'
import { useCreationSection } from 'applets/energy/common/buildingCreation/CreationProvider'
import {
  UTILITIES_PATH,
  UTILITY_FIELDS,
  utilityControl,
  type UtilityField,
} from 'applets/energy/common/savedBuildings/utilities'
import {
  parseUtilityInput,
  changeUtility,
  utilityValue,
  invalidUtilityControls,
} from 'applets/energy/common/buildingCreation/utilities/model'
import { formatPersonalNumber } from 'applets/energy/common/savedBuildings/personalValue'
import { CreationCopy } from './CreationSections'
import { UtilitiesCopy } from './UtilitiesCopy'

export const UtilitiesForm = ({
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
    { key: buildingKey, section: 'utilities' }
  )
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    heading.current?.focus()
    // Observe current owner state when reopening a retained section. Atomic
    // rebase protection preserves edits and requires deliberate reconciliation.
    if (controller) void controller.loadBaseline(buildingKey)
  }, [buildingKey, controller])
  if (!controller || !draft || !status) return null
  const awaitingBaseline = draft.baselineStatus === 'loading'
  const utilities = draft.values[UTILITIES_PATH]
  const invalid = status.errors.includes(UTILITIES_PATH)
    ? invalidUtilityControls(utilities)
    : []
  const input = (field: UtilityField) => {
    const control = utilityControl(field)
    const value = utilityValue(utilities, field)
    const raw = draft.buffers?.[control]
    const error =
      !!raw?.invalid ||
      invalid.includes(control) ||
      Object.hasOwn(draft.utilityErrors ?? {}, control)
    const provenance = error
      ? 'invalid'
      : value === undefined
        ? 'missing'
        : value === null
          ? 'unknown'
          : 'personal'
    return (
      <TextFieldWithLabel
        key={control}
        id={`energy-utilities-${field.name}`}
        label={<UtilitiesCopy name={`field.${field.name}`} />}
        value={raw?.raw ?? (value == null ? '' : formatPersonalNumber(value))}
        inputMode={field.leaf === 'calendar_year' ? 'numeric' : 'decimal'}
        disabled={awaitingBaseline}
        onChange={(event) => {
          if (awaitingBaseline) return
          const raw = event.target.value
          const parsed = parseUtilityInput({ field, raw })
          buffer({
            path: UTILITIES_PATH,
            control,
            raw,
            value:
              parsed === undefined
                ? undefined
                : changeUtility({ utilities, field, value: parsed }),
          })
        }}
        error={error}
        helperText={
          error ? (
            <UtilitiesCopy
              name={
                field.leaf === 'calendar_year' ? 'error.year' : 'error.amount'
              }
            />
          ) : undefined
        }
        trailing={
          <FieldStatus
            status={provenance}
            label={`${t(`utilities.field.${field.name}`)}: ${t(`utilities.status.${provenance}`)}`}
            help={
              provenance === 'missing' ? (
                <TText ns="energiakartta" keyName="onboarding.missing_fields" />
              ) : (
                <UtilitiesCopy name={`status.${provenance}`} />
              )
            }
          />
        }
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
      data-testid="energy-utilities-form"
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
          <CreationCopy name="section.utilities" />
        </Box>
        <Box role="status" aria-live="polite" sx={{ mb: 3 }}>
          <CreationCopy
            name={
              draft.mutation === 'pending'
                ? 'saving'
                : status.saved
                  ? 'saved'
                  : status.dirty
                    ? 'unsaved'
                    : 'not_saved'
            }
          />
          <Box>
            <UtilitiesCopy
              name={status.dirty ? 'draft_notice' : 'personal_notice'}
            />
          </Box>
        </Box>
        <Box component="p">
          <UtilitiesCopy name="scope" />
        </Box>
        <Box component="p">
          <UtilitiesCopy name="unknown_help" />
        </Box>
        {(['electricity', 'water'] as const).map((group) => (
          <Box
            component="fieldset"
            key={group}
            sx={{ p: 0, m: 0, mt: 4, border: 0, minWidth: 0 }}
          >
            <Box
              component="legend"
              sx={{ fontSize: 12, fontWeight: 700, mb: 2 }}
            >
              <UtilitiesCopy name={group} />
            </Box>
            <Box component="p" sx={{ mt: 0, mb: 3 }}>
              <UtilitiesCopy name={`${group}_help`} />
            </Box>
            {UTILITY_FIELDS.filter((field) => field.group === group).map(input)}
          </Box>
        ))}
        <Box component="p">
          <UtilitiesCopy name="year_help" />
        </Box>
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
            <UtilitiesCopy name="reset" />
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
