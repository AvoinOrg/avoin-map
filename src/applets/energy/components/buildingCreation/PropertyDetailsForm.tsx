import { useEffect, useRef } from 'react'
import { useTranslate, useTolgee } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TextFieldWithLabel from '#/components/common/TextFieldWithLabel'
import DropDownSelectWithLabel from '#/components/common/DropDownSelectWithLabel'
import TText from '#/components/common/TText'
import { FieldStatus } from '#/components/common/FieldStatus'
import { useCreationSection } from 'applets/energy/common/buildingCreation/CreationProvider'
import {
  formatEuroCents,
  parsePropertyInput,
  PROPERTY_PATHS,
  type PropertyPath,
} from 'applets/energy/common/buildingCreation/property/model'
import { CreationCopy } from './CreationSections'

export const PropertyCopy = ({ name }: { name: string }) => (
  <TText ns="energiakartta" keyName={`property.${name}`} />
)
const fieldNames: Record<PropertyPath, string> = {
  display_name: 'name',
  'overrides.main_purpose': 'purpose',
  'overrides.construction_year': 'construction_year',
  'scenario_inputs.personal_energy_class': 'class',
  'scenario_inputs.personal_energy_class_date': 'assessment_year',
  'scenario_inputs.resident_count': 'residents',
  'scenario_inputs.apartment_studio_count': 'studio',
  'scenario_inputs.apartment_two_room_count': 'two_room',
  'scenario_inputs.apartment_three_room_count': 'three_room',
  'scenario_inputs.apartment_four_plus_room_count': 'four_plus_room',
  'scenario_inputs.annual_maintenance_charge_eur_cents': 'charge',
}
const fieldId = (path: PropertyPath) => 'energy-property-' + fieldNames[path]
export const PropertyDetailsForm = ({
  buildingKey,
  onBack,
  onCancel,
  focusResidents,
}: {
  buildingKey: string
  onBack: () => void
  onCancel: () => void
  focusResidents?: boolean
}) => {
  const { t } = useTranslate('energiakartta')
  const language = useTolgee(['language']).getLanguage()?.startsWith('fi')
    ? 'fi'
    : 'en'
  const { controller, draft, preview, status, buffer, save, reset } =
    useCreationSection({ key: buildingKey, section: 'property' })
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const residents = focusResidents
      ? form.current?.querySelector<HTMLElement>(
          '#' + fieldId('scenario_inputs.resident_count')
        )
      : null
    const target = residents ?? heading.current
    target?.focus()
  }, [buildingKey, focusResidents])
  if (!draft || !status || !controller) return null
  const read = (path: PropertyPath): string => {
    const raw = draft.buffers?.[path]?.raw
    if (raw !== undefined) return raw
    const value = Object.hasOwn(draft.values, path)
      ? draft.values[path]
      : path.startsWith('overrides.')
        ? preview?.details[path.slice(10) as keyof typeof preview.details]
        : null
    if (value == null) return ''
    if (typeof value === 'object')
      return 'grade' in value
        ? `${value.grade}|${value.scale}`
        : String(value.year)
    return path === 'scenario_inputs.annual_maintenance_charge_eur_cents'
      ? formatEuroCents(Number(value), language)
      : String(value)
  }
  const change = (path: PropertyPath, raw: string) =>
    buffer({ path, raw, value: parsePropertyInput({ path, raw }) })
  const error = (path: PropertyPath) =>
    status.errors.includes(path) || !!draft.error?.fields.includes(path)
  const statusFor = (path: PropertyPath) =>
    error(path)
      ? ('invalid' as const)
      : path === 'display_name' && !draft.values.display_name
        ? ('missing' as const)
        : Object.hasOwn(draft.values, path)
          ? draft.values[path] === null
            ? ('unknown' as const)
            : ('personal' as const)
          : read(path)
            ? ('source' as const)
            : ('missing' as const)
  const fieldStatus = (path: PropertyPath) => (
    <FieldStatus
      label={`${t('property.field.' + fieldNames[path])}: ${t('property.status.' + statusFor(path))}; ${t(status.saved ? 'creation.saved' : 'creation.unsaved')}`}
      status={statusFor(path)}
      help={
        <PropertyCopy
          name={
            statusFor(path) === 'missing'
              ? 'missing_help'
              : `status.${statusFor(path)}`
          }
        />
      }
    />
  )
  const textField = (path: PropertyPath, compact = false) => (
    <TextFieldWithLabel
      key={path}
      id={fieldId(path)}
      label={<PropertyCopy name={'field.' + fieldNames[path]} />}
      value={read(path)}
      onChange={(event) => change(path, event.target.value)}
      inputMode={
        path === 'display_name'
          ? 'text'
          : path.endsWith('_cents')
            ? 'decimal'
            : 'numeric'
      }
      error={error(path)}
      helperText={
        error(path) ? (
          <PropertyCopy
            name={
              path.endsWith('_cents')
                ? 'error.money'
                : path === 'scenario_inputs.personal_energy_class_date'
                  ? 'error.assessment_year'
                  : path === 'overrides.construction_year'
                    ? 'error.construction_year'
                    : path === 'scenario_inputs.resident_count'
                      ? 'error.residents'
                      : path === 'display_name'
                        ? 'error.name'
                        : 'error.count'
            }
          />
        ) : undefined
      }
      trailing={fieldStatus(path)}
      labelSx={{
        px: 0,
        fontSize: 11,
        lineHeight: '16px',
        letterSpacing: '0.8px',
        mb: 1,
        ...(path.startsWith('scenario_inputs.apartment_')
          ? { fontSize: 10, maxWidth: 88, px: 0 }
          : {}),
      }}
      sx={{
        mb: compact ? 2 : 4,
        ...(compact
          ? {
              display: 'grid',
              gridTemplateColumns: '1fr 120px',
              alignItems: 'center',
              '& > p': { gridColumn: '1 / -1' },
            }
          : {}),
        ...(path.startsWith('scenario_inputs.apartment_')
          ? { display: 'block', width: 120, ml: 'auto' }
          : {}),
      }}
      textFieldSx={{
        fontSize: 11,
        minHeight: 28,
        ...(compact ? { width: 88, ml: 'auto' } : {}),
      }}
    />
  )
  const dropdown = ({
    path,
    value,
    options,
    onChange,
    labelKey,
  }: {
    path: PropertyPath
    value: string
    options: { label: string; value: string }[]
    onChange: (value: string) => void
    labelKey: string
  }) => (
    <DropDownSelectWithLabel
      value={value}
      label={t(labelKey)}
      ariaLabel={t(labelKey)}
      options={options}
      allowEmpty
      id={fieldId(path) + (labelKey === 'property.class_scale' ? '-scale' : '')}
      ariaInvalid={error(path)}
      ariaDescribedby={error(path) ? fieldId(path) + '-error' : undefined}
      onChange={(event) => onChange(event.target.value)}
      successIndicatorMode="hidden"
      labelSx={{ px: 0, fontSize: 11, letterSpacing: '0.8px' }}
      sx={
        path === 'scenario_inputs.personal_energy_class'
          ? {
              display: 'grid',
              gridTemplateColumns: '1fr 88px',
              alignItems: 'center',
            }
          : undefined
      }
      headerSx={{
        px: 0,
        mb: path === 'scenario_inputs.personal_energy_class' ? 0 : 1,
      }}
      selectSx={{ height: 28, minHeight: 28 }}
    />
  )
  const purpose = read('overrides.main_purpose')
  const choices =
    controller.purposeCatalog?.choices
      .filter((c) => c.selectable)
      .map((c) => ({
        value: c.code,
        label:
          c[language === 'fi' ? 'label_fi' : 'label_en'] ||
          t('property.code_without_label', { code: c.code }),
      })) ?? []
  if (purpose && !choices.some((c) => c.value === purpose))
    choices.unshift({
      value: purpose,
      label: t('property.historical_code', { code: purpose }),
    })
  const [grade = '', scale = ''] = read(
    'scenario_inputs.personal_energy_class'
  ).split('|')
  const completeness = status.completion
  return (
    <Box
      component="form"
      ref={form}
      data-testid="energy-property-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!status.canSave) {
          form.current
            ?.querySelector<HTMLElement>('[aria-invalid="true"]')
            ?.focus()
          return
        }
        void save()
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
          px: 0,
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
            mb: 4,
            pb: 1,
            borderBottom: '1px dotted #aaa',
            '&:focus': { outline: 'none' },
          }}
        >
          <CreationCopy name="section.property" />
        </Box>
        {draft.baselineStatus === 'loading' && (
          <Box role="status" sx={{ mb: 2 }}>
            <TText ns="energiakartta" keyName="saved_building.loading" />
          </Box>
        )}
        <Box role="status" aria-live="polite" sx={{ mb: 3, color: '#555' }}>
          <PropertyCopy
            name={`completion.${completeness?.completeness ?? 'unavailable'}`}
          />{' '}
          {completeness && (
            <span>
              {(4 -
                completeness.missing_paths.length -
                completeness.unavailable_paths.length) *
                25}
              %
            </span>
          )}
          <Box>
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
          </Box>
          {!!completeness &&
            [
              ...completeness.missing_paths,
              ...completeness.unavailable_paths,
            ].some(
              (p) =>
                p === 'details.floor_area' || p === 'details.heating_method'
            ) && (
              <Box sx={{ mt: 1 }}>
                <PropertyCopy name="systems_dependencies" />
              </Box>
            )}
        </Box>
        {textField('display_name')}
        <Box sx={{ mb: 4 }}>
          <Box sx={{ display: 'flex', alignItems: 'end', gap: 0 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              {dropdown({
                path: 'overrides.main_purpose',
                value: purpose,
                options: choices,
                onChange: (value) => change('overrides.main_purpose', value),
                labelKey: 'property.field.purpose',
              })}
            </Box>
            {fieldStatus('overrides.main_purpose')}
          </Box>
          <Box
            id={fieldId('overrides.main_purpose') + '-error'}
            role={error('overrides.main_purpose') ? 'alert' : undefined}
            sx={{ color: '#b32121', mt: 1 }}
          >
            {error('overrides.main_purpose') && (
              <PropertyCopy name="error.purpose" />
            )}
          </Box>
          {controller.catalogStatus !== 'available' && (
            <Box role="status">
              <PropertyCopy
                name={
                  controller.catalogStatus === 'loading'
                    ? 'catalog_loading'
                    : 'catalog_unavailable'
                }
              />
              <Button
                type="button"
                disabled={controller.catalogStatus === 'loading'}
                onClick={() => void controller.loadPurposeCatalog()}
              >
                <CreationCopy name="retry" />
              </Button>
            </Box>
          )}
        </Box>
        {textField('overrides.construction_year')}
        <Box sx={{ mb: 4 }}>
          <Box sx={{ display: 'flex', alignItems: 'end' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              {dropdown({
                path: 'scenario_inputs.personal_energy_class',
                value: grade,
                options: ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((value) => ({
                  value,
                  label: value,
                })),
                onChange: (value) =>
                  change(
                    'scenario_inputs.personal_energy_class',
                    `${value}|${scale}`
                  ),
                labelKey: 'property.field.class',
              })}
            </Box>
            {fieldStatus('scenario_inputs.personal_energy_class')}
          </Box>
          <Box sx={{ mt: 2, mr: 4 }}>
            {dropdown({
              path: 'scenario_inputs.personal_energy_class',
              value: scale,
              options: ['2013', '2018'].map((value) => ({
                value,
                label: value,
              })),
              onChange: (value) =>
                change(
                  'scenario_inputs.personal_energy_class',
                  `${grade}|${value}`
                ),
              labelKey: 'property.class_scale',
            })}
          </Box>
          {error('scenario_inputs.personal_energy_class') && (
            <Box
              id={fieldId('scenario_inputs.personal_energy_class') + '-error'}
              role="alert"
              sx={{ color: '#b32121', mt: 1 }}
            >
              <PropertyCopy name="error.class" />
            </Box>
          )}
          <Box sx={{ mt: 1, color: '#555' }}>
            <PropertyCopy name="personal_notice" />
          </Box>
          <Button
            type="button"
            onClick={() => change('scenario_inputs.personal_energy_class', '')}
            sx={{ fontSize: 10, mt: 1 }}
          >
            <PropertyCopy name="clear_class" />
          </Button>
        </Box>
        {textField('scenario_inputs.personal_energy_class_date', true)}
        {textField('scenario_inputs.resident_count', true)}
        <Box
          component="fieldset"
          sx={{ border: 0, p: 0, m: 0, my: 4, position: 'relative' }}
        >
          <Box
            component="legend"
            sx={{
              p: 0,
              position: 'absolute',
              top: 24,
              left: 0,
              width: 'calc(100% - 136px)',
            }}
          >
            <PropertyCopy name="apartment_counts" />
          </Box>
          {PROPERTY_PATHS.filter((p) =>
            p.startsWith('scenario_inputs.apartment_')
          ).map((p) => textField(p, true))}
        </Box>
        {textField('scenario_inputs.annual_maintenance_charge_eur_cents', true)}
        <Box sx={{ color: '#555', mt: 1, mb: 5 }}>
          <PropertyCopy name="money_help" />
        </Box>
        {draft.error &&
          !['conflict', 'outcome-unknown'].includes(draft.mutation) && (
            <Box role="alert" sx={{ color: '#b32121', mb: 2 }}>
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
        <Box
          sx={{
            display: 'flex',
            gap: 3,
            justifyContent: 'flex-start',
            mt: 8,
            flexWrap: 'wrap',
          }}
        >
          <Button
            type="button"
            variant="outlined"
            sx={{
              width: 146,
              minWidth: 0,
              minHeight: 28,
              px: 1,
              fontSize: 10,
              lineHeight: '14px',
              letterSpacing: '1px',
              fontWeight: 700,
              border: '0.5px solid #111',
            }}
            disabled={draft.mutation === 'pending'}
            onClick={reset}
          >
            <PropertyCopy name="reset" />
          </Button>
          <Button
            type="submit"
            disabled={!status.canSave}
            variant="contained"
            sx={{
              width: 82,
              minWidth: 0,
              minHeight: 28,
              px: 1,
              fontSize: 10,
              lineHeight: '14px',
              letterSpacing: '1px',
              fontWeight: 700,
              bgcolor: '#bce9b4',
              color: '#111',
              border: '0.5px solid #0a4835',
              '&:disabled, &[data-disabled]': {
                bgcolor: '#d9d9d9',
                color: '#999',
                borderColor: 'transparent',
              },
            }}
          >
            <PropertyCopy name="save" />
          </Button>
        </Box>
      </Box>
    </Box>
  )
}
