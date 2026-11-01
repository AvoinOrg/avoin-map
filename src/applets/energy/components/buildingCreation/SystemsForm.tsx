import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslate, useTolgee } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TextFieldWithLabel from '#/components/common/TextFieldWithLabel'
import DropDownSelectWithLabel from '#/components/common/DropDownSelectWithLabel'
import DropDownMultiSelect from '#/components/common/DropDownMultiSelect'
import TText from '#/components/common/TText'
import SwitchWithLabel from '#/components/common/SwitchWithLabel'
import { FieldStatus } from '#/components/common/FieldStatus'
import { useCreationSection } from 'applets/energy/common/buildingCreation/CreationProvider'
import {
  HEATING_METHOD_CODES,
  HEATING_ENERGY_SOURCE_CODES,
} from 'applets/energy/common/buildingCodes'
import {
  EQUIPMENT_KEYS,
  QUANTITY_KEYS,
  SYSTEMS_PATH,
  type Systems,
} from 'applets/energy/common/savedBuildings/hvac'
import {
  editableSystems,
  editableQuantities,
  editableEquipment,
  invalidSystemsControls,
  parsePersonalNumber,
  replaceSource,
  selectSources,
  updateSource,
} from 'applets/energy/common/buildingCreation/systems/model'
import {
  shareControl,
  sourceControl,
  type ControlKey,
  type SystemsControl,
} from 'applets/energy/common/buildingCreation/systems/controls'
import type { WritablePath } from 'applets/energy/common/buildingCreation/fields'
import { CreationCopy } from './CreationSections'
import { SystemsCopySelector } from './SystemsCopySelector'

export const SystemsCopy = ({ name }: { name: string }) => (
  <TText ns="energiakartta" keyName={`systems.${name}`} />
)
const groupSx = { border: 0, p: 0, m: 0, mb: 5, minWidth: 0 }
const labelSx = {
  px: 0,
  fontSize: 11,
  lineHeight: '16px',
  letterSpacing: '0.8px',
}
const Group = ({
  name,
  children,
  disclaimer = false,
}: {
  name: string
  children: ReactNode
  disclaimer?: boolean
}) => (
  <Box
    component="fieldset"
    aria-describedby={disclaimer ? `systems-${name}-description` : undefined}
    sx={groupSx}
  >
    <Box component="legend" sx={{ ...labelSx, mb: 2 }}>
      <SystemsCopy name={name} />
    </Box>
    {disclaimer && (
      <Box
        id={`systems-${name}-description`}
        sx={{
          color: '#505050',
          fontSize: 11,
          lineHeight: '17px',
          letterSpacing: '0.2px',
          mb: 3,
        }}
      >
        <SystemsCopy name={`disclaimer.${name}`} />
      </Box>
    )}
    {children}
  </Box>
)
const Coefficients = ({ label }: { label?: string }) => {
  const { t } = useTranslate('energiakartta')
  return (
    <Box
      component="details"
      sx={{
        mt: 2,
        mb: 4,
        color: '#555',
        bgcolor: '#e9e9e9',
        borderRadius: 2,
        p: 1.5,
      }}
    >
      <Box
        component="summary"
        aria-label={label ? `${label} · TBD` : undefined}
        sx={{ cursor: 'pointer', fontSize: 10 }}
      >
        <SystemsCopy name="coefficients" /> · TBD
      </Box>
      <Box aria-describedby="systems-coefficients-description" sx={{ mt: 2 }}>
        <Box
          sx={{
            fontSize: 11,
            lineHeight: '17px',
            letterSpacing: '0.2px',
            mb: 2,
          }}
        >
          <SystemsCopy name="disclaimer.coefficients" />
        </Box>
        {[
          'emissions',
          'heat_price',
          'electricity_price',
          'transmission_price',
        ].map((name) => (
          <Box
            key={name}
            sx={{
              display: 'flex',
              gap: 1,
              justifyContent: 'space-between',
              my: 1.5,
            }}
          >
            <SystemsCopy name={`coefficient.${name}`} />
            <Button
              type="button"
              disabled
              aria-label={`${label}: ${t('systems.coefficient.' + name)} TBD`}
              sx={{ bgcolor: '#ddd', color: '#555' }}
            >
              TBD
            </Button>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
export const SystemsForm = ({
  buildingKey,
  onBack,
  onCancel,
}: {
  buildingKey: string
  onBack: () => void
  onCancel: () => void
}) => {
  const { t } = useTranslate('energiakartta')
  const language = useTolgee(['language']).getLanguage()?.startsWith('fi')
    ? 'fi'
    : 'en'
  const {
    controller,
    draft,
    preview,
    status,
    edit,
    buffer,
    save,
    reset,
    discard,
  } = useCreationSection({ key: buildingKey, section: 'systems' })
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [buildingKey])
  if (!draft || !controller || !status) return null
  const systems = draft.values[SYSTEMS_PATH]
  const sources = systems?.heating?.sources ?? []
  const capability = controller.representation
  const structuredAvailable = capability.version === 3 && !capability.blocked
  const change = (next: Systems) =>
    controller.editSection({
      key: buildingKey,
      section: 'systems',
      intent: { set: { [SYSTEMS_PATH]: next } },
      preserveControls: true,
    })
  const current = () =>
    editableSystems(controller.get(buildingKey)?.values[SYSTEMS_PATH])
  const invalidChoices = invalidSystemsControls({
    values: draft.values,
    entry: draft,
    catalog: controller.hvacCatalog,
  })
  const error = (control: ControlKey) =>
    invalidChoices.includes(control as SystemsControl) ||
    status.errors.includes(control as WritablePath) ||
    !!draft.buffers?.[control]?.invalid ||
    draft.error?.controls.includes(control) ||
    (!draft.error?.controls.length &&
      draft.error?.fields.includes(control as WritablePath))
  const message = (control: ControlKey) =>
    error(control) ? (
      <Box
        id={`error-${control}`}
        role="alert"
        sx={{ color: '#a32121', mt: 1 }}
      >
        <SystemsCopy name="error.input" />
      </Box>
    ) : null
  const state = (value: unknown, control: ControlKey) =>
    error(control)
      ? ('invalid' as const)
      : value === null
        ? ('unknown' as const)
        : value === undefined
          ? ('missing' as const)
          : ('personal' as const)
  const fieldStatus = ({
    value,
    control,
    label,
  }: {
    value: unknown
    control: ControlKey
    label: string
  }) => (
    <FieldStatus
      status={state(value, control)}
      label={`${label}: ${t('property.status.' + state(value, control))}`}
      help={
        <TText
          ns="energiakartta"
          keyName={'property.status.' + state(value, control)}
        />
      }
    />
  )
  const clearControl = (control: SystemsControl) => {
    // Explicit reset/unknown clears just this raw buffer; other unfinished inputs survive.
    controller.clearControl({ key: buildingKey, section: 'systems', control })
  }
  const numeric = ({
    control,
    value,
    label,
    description,
    update,
  }: {
    control: SystemsControl
    value: number | null | undefined
    label: string
    description: string
    update: (value: number | null | undefined) => Systems
  }) => (
    <Box key={control} sx={{ my: 3 }}>
      <TextFieldWithLabel
        id={control}
        label={label}
        aria-describedby={`${description}${error(control) ? ` error-${control}` : ''}`}
        value={
          draft.buffers?.[control]?.raw ??
          (value == null
            ? ''
            : String(value).replace('.', language === 'fi' ? ',' : '.'))
        }
        onChange={(event) => {
          const raw = event.target.value,
            parsed = parsePersonalNumber(raw)
          buffer({
            path: SYSTEMS_PATH,
            control,
            raw,
            ...(parsed.kind === 'invalid'
              ? {}
              : {
                  value: update(
                    parsed.kind === 'empty' ? undefined : parsed.value
                  ),
                }),
          })
        }}
        inputMode="decimal"
        error={error(control)}
        trailing={fieldStatus({ value, control, label })}
        labelSx={labelSx}
        sx={{
          display: 'grid',
          gridTemplateColumns: '1fr 112px',
          alignItems: 'center',
          gap: 1,
        }}
        textFieldSx={{ width: 80, minHeight: 28, fontSize: 11 }}
      />
      {message(control)}
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1 }}>
        <Button
          type="button"
          aria-label={`${label}: ${t('systems.unknown')}`}
          onClick={() => {
            change(update(null))
            clearControl(control)
          }}
          sx={{ fontSize: 10 }}
        >
          <SystemsCopy name="unknown" />
        </Button>
        <Button
          type="button"
          aria-label={`${label}: ${t('systems.clear')}`}
          onClick={() => {
            change(update(undefined))
            clearControl(control)
          }}
          sx={{ fontSize: 10 }}
        >
          <SystemsCopy name="clear" />
        </Button>
      </Box>
    </Box>
  )
  const catalogLabel = (
    choice: { code: string; label_fi: string | null; label_en: string | null },
    group: 'heating' | 'cooling' | 'ventilation'
  ) =>
    (group === 'heating'
      ? language === 'fi'
        ? choice.label_fi
        : choice.label_en
      : language === 'fi'
        ? choice.label_fi
        : null) || t(`systems.option.${group}.${choice.code.split(':').at(-1)}`)
  const options = (
    group: 'heating' | 'cooling' | 'ventilation',
    selected: string[]
  ) => {
    const inventory = controller.hvacCatalog?.[`${group}_choices`] ?? []
    const list = inventory
      .filter((choice) => choice.selectable || selected.includes(choice.code))
      .map((choice) => ({
        value: choice.code,
        label: catalogLabel(choice, group),
      }))
    for (const code of selected)
      if (!list.some((item) => item.value === code))
        list.push({
          value: code,
          label: t('systems.retained_choice', { code }),
        })
    return list
  }
  const sourceLabel = (code: string) =>
    options('heating', [code]).find((item) => item.value === code)!.label
  const primary = systems?.heating?.primary_source_id
  const primarySource = sources.find((source) => source.source_id === primary)
  const primaryControls: ControlKey[] = [
    `${SYSTEMS_PATH}:primary`,
    ...(primarySource ? [sourceControl(primarySource.source_id)] : []),
  ]
  const additionalControls = sources
    .filter((source) => source.source_id !== primary)
    .map((source) => sourceControl(source.source_id))
  const heatingDescription = (controls: readonly ControlKey[]) =>
    [
      'systems-heating-description',
      ...controls.filter(error).map((control) => `error-${control}`),
    ].join(' ')

  const selectPrimary = (code: string) => {
    let next = current()
    if (code === 'unknown' || !code) {
      const heating = { ...(next.heating ?? { sources: [] }) }
      if (code) heating.primary_source_id = null
      else delete heating.primary_source_id
      change({ ...next, heating })
      return
    }
    const existing = next.heating?.sources.find(
      (source) => source.source_code === code
    )
    if (existing) {
      change({
        ...next,
        heating: { ...next.heating!, primary_source_id: existing.source_id },
      })
      return
    }
    if (primarySource)
      next = replaceSource({ systems: next, id: primarySource.source_id, code })
    else
      next = selectSources({
        systems: next,
        codes: [...sources.map((source) => source.source_code), code],
      })
    change({
      ...next,
      heating: {
        ...next.heating!,
        primary_source_id: next.heating!.sources.find(
          (source) => source.source_code === code
        )!.source_id,
      },
    })
  }
  const sourceRow = (source: (typeof sources)[number], index: number) => (
    <Box
      key={source.source_id}
      sx={{ borderBottom: '1px dotted #aaa', pb: 2, mb: 3 }}
    >
      {numeric({
        control: shareControl(source.source_id),
        value: source.share_percent,
        label: t('systems.share', { source: sourceLabel(source.source_code) }),
        description: 'systems-heating-description',
        update: (value) => {
          const sourceNow = current().heating!.sources.find(
            (item) => item.source_id === source.source_id
          )!
          const changed = { ...sourceNow }
          if (value === undefined) delete changed.share_percent
          else changed.share_percent = value
          return updateSource({ systems: current(), source: changed })
        },
      })}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Button
          type="button"
          aria-label={t('systems.move_up', {
            source: sourceLabel(source.source_code),
          })}
          disabled={index === 0}
          onClick={() => {
            const next = current(),
              reordered = [...next.heating!.sources]
            ;[reordered[index - 1], reordered[index]] = [
              reordered[index],
              reordered[index - 1],
            ]
            change({
              ...next,
              heating: { ...next.heating!, sources: reordered },
            })
          }}
        >
          ↑
        </Button>
        <Button
          type="button"
          aria-label={t('systems.remove', {
            source: sourceLabel(source.source_code),
          })}
          onClick={() =>
            change(
              selectSources({
                systems: current(),
                codes: sources
                  .filter((item) => item.source_id !== source.source_id)
                  .map((item) => item.source_code),
              })
            )
          }
        >
          <SystemsCopy name="remove_source" />
        </Button>
      </Box>
      {message(sourceControl(source.source_id))}
      <Coefficients
        label={t('systems.coefficients_for', {
          source: sourceLabel(source.source_code),
        })}
      />
    </Box>
  )
  const selectedCodes = (group: 'cooling' | 'ventilation') => {
    const value = systems?.[group]
    return value?.kind === 'selected'
      ? 'codes' in value
        ? value.codes
        : [value.code]
      : value?.kind === 'multiple'
        ? value.codes
        : []
  }
  const groupChoices = (group: 'cooling' | 'ventilation') => {
    const selected = selectedCodes(group),
      control = `${SYSTEMS_PATH}:${group}` as SystemsControl
    return (
      <Group name={group}>
        <DropDownMultiSelect
          value={selected}
          options={options(group, selected)}
          ariaLabel={t('systems.' + group)}
          id={`systems-${group}`}
          ariaInvalid={!!error(control)}
          ariaDescribedby={`systems-${group}-state${error(control) ? ` error-${control}` : ''}`}
          placeholder={<SystemsCopy name="select" />}
          disabled={!structuredAvailable}
          onChange={(event) => {
            const codes = event.target.value,
              next = current()
            if (!codes.length) {
              delete next[group]
              change(next)
              return
            }
            change({
              ...next,
              [group]:
                group === 'ventilation' && codes.length === 1
                  ? { kind: 'selected', code: codes[0] }
                  : {
                      kind: group === 'ventilation' ? 'multiple' : 'selected',
                      codes,
                    },
            })
          }}
          selectSx={{ minHeight: 28, fontSize: 11 }}
        />
        <Box id={`systems-${group}-state`} sx={{ my: 1, color: '#555' }}>
          <SystemsCopy
            name={
              systems === null || systems?.[group] === null
                ? 'unknown'
                : systems?.[group]?.kind === 'none'
                  ? 'none'
                  : systems?.[group]
                    ? 'personal'
                    : 'unanswered'
            }
          />
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {['none', 'unknown', 'clear'].map((action) => (
            <Button
              key={action}
              type="button"
              disabled={!structuredAvailable}
              aria-label={`${t('systems.' + group)}: ${t('systems.' + action)}`}
              onClick={() => {
                const next = { ...current() }
                if (action === 'clear') delete next[group]
                else
                  Object.assign(next, {
                    [group]: action === 'none' ? { kind: 'none' } : null,
                  })
                change(next)
              }}
              sx={{ fontSize: 10 }}
            >
              <SystemsCopy name={action} />
            </Button>
          ))}
        </Box>
        {group === 'ventilation' && selected.includes('3') && (
          <Box sx={{ mt: 2 }}>
            <SystemsCopy name="ventilation_caveat" />
          </Box>
        )}
        {message(control)}
      </Group>
    )
  }
  const scalar = (
    path: Exclude<
      (typeof import('applets/energy/common/buildingCreation/systems/model').SYSTEMS_PATHS)[number],
      typeof SYSTEMS_PATH
    >,
    codes?: readonly string[]
  ) => {
    const value = draft.values[path],
      label = t('systems.legacy.' + path.slice(10)),
      raw = draft.buffers?.[path]?.raw ?? (value == null ? '' : String(value))
    const opts =
      codes?.map((code) => ({
        value: code,
        label:
          path === 'overrides.ventilation_type_id'
            ? t('systems.option.ventilation.' + code)
            : t(`sidebar.building_info.codes.${path.slice(10)}.${code}`),
      })) ?? []
    if (raw && codes && !opts.some((item) => item.value === raw))
      opts.push({
        value: raw,
        label: t('systems.retained_choice', { code: raw }),
      })
    return (
      <Box key={path} sx={{ my: 3 }}>
        {codes ? (
          <DropDownSelectWithLabel
            label={label}
            ariaLabel={label}
            value={raw}
            options={opts}
            allowEmpty
            onChange={(event) =>
              edit({ set: { [path]: event.target.value || null } })
            }
            ariaInvalid={!!error(path)}
            ariaDescribedby={error(path) ? `error-${path}` : undefined}
            successIndicatorMode="hidden"
            labelSx={labelSx}
          />
        ) : (
          <TextFieldWithLabel
            id={path}
            label={label}
            value={raw}
            error={!!error(path)}
            aria-describedby={error(path) ? `error-${path}` : undefined}
            inputMode={path === 'overrides.floor_area' ? 'decimal' : 'text'}
            labelSx={labelSx}
            onChange={(event) => {
              const input = event.target.value,
                parsed = parsePersonalNumber(input)
              buffer({
                path,
                raw: input,
                value:
                  path === 'overrides.floor_area'
                    ? parsed.kind === 'value'
                      ? parsed.value
                      : parsed.kind === 'empty'
                        ? null
                        : undefined
                    : input || null,
              })
            }}
          />
        )}
        {message(path)}
        <Button
          type="button"
          aria-label={`${label}: ${t('systems.clear')}`}
          onClick={() => edit({ unset: [path] })}
          sx={{ fontSize: 10 }}
        >
          <SystemsCopy name="clear" />
        </Button>
        {!Object.hasOwn(draft.values, path) && (
          <Box sx={{ color: '#555' }}>
            <SystemsCopy name="registry_current" />:{' '}
            {String(
              preview?.details[
                path.slice(10) as keyof typeof preview.details
              ] ?? '—'
            )}
          </Box>
        )}
      </Box>
    )
  }
  return (
    <Box
      component="form"
      data-testid="energy-systems-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (status.canSave && !capability.blocked) void save()
      }}
      sx={{
        bgcolor: '#f4f4f4',
        minHeight: '100%',
        fontSize: 11,
        lineHeight: '16px',
        letterSpacing: '0.8px',
        pb: { mobile: 12, desktop: 10 },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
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
      <Box sx={{ width: 'calc(100% - 48px)', maxWidth: 272, mx: 'auto' }}>
        <Box
          component="h2"
          ref={heading}
          tabIndex={-1}
          sx={{
            color: '#075cff',
            fontSize: 12,
            lineHeight: '18px',
            letterSpacing: '1.2px',
            fontWeight: 400,
            textTransform: 'uppercase',
            mt: 4,
            mb: 4,
            pb: 1,
            borderBottom: '1px dotted #aaa',
          }}
        >
          <CreationCopy name="section.systems" />
        </Box>
        <SystemsCopySelector
          controller={controller}
          buildingKey={buildingKey}
        />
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
          />{' '}
          ·{' '}
          <TText
            ns="energiakartta"
            keyName={`property.completion.${status.completion?.completeness ?? 'unavailable'}`}
          />
        </Box>
        {capability.status !== 'available' && (
          <Box role="status" sx={{ mb: 4 }}>
            <SystemsCopy
              name={
                capability.status === 'legacy'
                  ? 'legacy_unavailable'
                  : 'catalog_unavailable'
              }
            />
            <Button
              type="button"
              onClick={() => void controller.loadHvacCatalog()}
              disabled={capability.status === 'loading'}
            >
              <CreationCopy name="retry" />
            </Button>
          </Box>
        )}
        <fieldset
          disabled={!structuredAvailable}
          style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
        >
          <Group name="heating" disclaimer>
            <Box sx={{ display: 'flex', alignItems: 'end' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <DropDownSelectWithLabel
                  id="systems-primary"
                  label={t('systems.primary')}
                  ariaLabel={t('systems.primary')}
                  value={
                    systems === null ||
                    systems?.heating === null ||
                    primary === null
                      ? 'unknown'
                      : (primarySource?.source_code ?? '')
                  }
                  allowEmpty
                  options={[
                    { value: 'unknown', label: t('systems.unknown') },
                    ...options(
                      'heating',
                      sources.map((source) => source.source_code)
                    ),
                  ]}
                  onChange={(event) => selectPrimary(event.target.value)}
                  ariaInvalid={primaryControls.some(error)}
                  ariaDescribedby={heatingDescription(primaryControls)}
                  successIndicatorMode="hidden"
                  labelSx={labelSx}
                  selectSx={{ height: 28, minHeight: 28 }}
                />
              </Box>
              {fieldStatus({
                value:
                  systems === null || systems?.heating === null
                    ? null
                    : primary,
                control:
                  primaryControls.find(error) ?? `${SYSTEMS_PATH}:primary`,
                label: t('systems.primary'),
              })}
            </Box>
            {message(`${SYSTEMS_PATH}:primary`)}
            {primarySource &&
              sourceRow(primarySource, sources.indexOf(primarySource))}
            <Box sx={{ mt: 4, mb: 1 }}>
              <SystemsCopy name="additional" />
            </Box>
            <DropDownMultiSelect
              value={sources
                .filter((source) => source.source_id !== primary)
                .map((source) => source.source_code)}
              options={options(
                'heating',
                sources.map((source) => source.source_code)
              ).filter((item) => item.value !== primarySource?.source_code)}
              renderValue={(selected, options) =>
                selected.length ? (
                  <Box
                    component="span"
                    sx={{
                      display: 'flex',
                      gap: 1,
                      alignItems: 'center',
                      minWidth: 0,
                    }}
                  >
                    <Box
                      component="span"
                      sx={{
                        flex: 1,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {options.map((option) => option.label).join(', ')}
                    </Box>
                    <Box
                      component="span"
                      aria-hidden
                      sx={{
                        bgcolor: '#2c8e74',
                        color: '#fff',
                        borderRadius: 3,
                        px: 0.75,
                        fontSize: 10,
                      }}
                    >
                      {selected.length}
                    </Box>
                  </Box>
                ) : (
                  <SystemsCopy name="select" />
                )
              }
              ariaLabel={t('systems.additional')}
              ariaInvalid={additionalControls.some(error)}
              ariaDescribedby={heatingDescription(additionalControls)}
              placeholder={<SystemsCopy name="select" />}
              onChange={(event) =>
                change(
                  selectSources({
                    systems: current(),
                    codes: [
                      ...sources
                        .filter(
                          (item) =>
                            item.source_id === primary ||
                            event.target.value.includes(item.source_code)
                        )
                        .map((item) => item.source_code),
                      ...event.target.value.filter(
                        (code) =>
                          !sources.some((item) => item.source_code === code)
                      ),
                    ],
                  })
                )
              }
              selectSx={{ height: 28, minHeight: 28 }}
            />
            {sources
              .filter((source) => source.source_id !== primary)
              .map((source) => sourceRow(source, sources.indexOf(source)))}
          </Group>
          <Group name="quantities" disclaimer>
            {QUANTITY_KEYS.map((key) =>
              numeric({
                control: `${SYSTEMS_PATH}:quantity:${key}`,
                value:
                  systems === null || systems?.heated_quantities === null
                    ? null
                    : systems?.heated_quantities?.[key],
                label: t('systems.quantity.' + key),
                description: 'systems-quantities-description',
                update: (value) => {
                  const next = current(),
                    quantities = editableQuantities(next.heated_quantities)
                  if (value === undefined) delete quantities[key]
                  else quantities[key] = value
                  return { ...next, heated_quantities: quantities }
                },
              })
            )}
          </Group>
          {groupChoices('cooling')}
          {groupChoices('ventilation')}
          <Group name="equipment" disclaimer>
            {EQUIPMENT_KEYS.map((key) => {
              const value =
                systems === null || systems?.equipment === null
                  ? null
                  : systems?.equipment?.[key]
              const setEquipment = (value: boolean | null | undefined) => {
                const next = current(),
                  equipment = editableEquipment(next.equipment)
                if (value === undefined) delete equipment[key]
                else equipment[key] = value
                change({ ...next, equipment })
              }
              return (
                <Box key={key} sx={{ my: 4 }}>
                  <SwitchWithLabel
                    checked={value === true}
                    disabled={!structuredAvailable}
                    onChange={(_event, checked) => setEquipment(checked)}
                    ariaLabel={t('systems.equipment.' + key)}
                    inputProps={{
                      'aria-describedby': `systems-equipment-description equipment-state-${key}`,
                    }}
                    labelSx={{ fontSize: 11 }}
                    sx={{ gap: 1.5 }}
                    controlSx={{
                      transform: 'scale(0.75)',
                      transformOrigin: 'left center',
                      mr: -1,
                    }}
                  >
                    <SystemsCopy name={'equipment.' + key} />
                  </SwitchWithLabel>
                  <Box
                    id={`equipment-state-${key}`}
                    sx={{ mt: 1, ml: 5.5, color: '#555' }}
                  >
                    <SystemsCopy
                      name={
                        value === undefined
                          ? 'unanswered'
                          : value === null
                            ? 'unknown'
                            : value
                              ? 'yes'
                              : 'no'
                      }
                    />
                  </Box>
                  <Box
                    sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}
                  >
                    <Button
                      type="button"
                      onClick={() => setEquipment(false)}
                      aria-label={`${t('systems.equipment.' + key)}: ${t('systems.no')}`}
                      sx={{ fontSize: 10 }}
                    >
                      <SystemsCopy name="no" />
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setEquipment(null)}
                      aria-label={`${t('systems.equipment.' + key)}: ${t('systems.unknown')}`}
                      sx={{ fontSize: 10 }}
                    >
                      <SystemsCopy name="unknown" />
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setEquipment(undefined)}
                      aria-label={`${t('systems.equipment.' + key)}: ${t('systems.clear')}`}
                      sx={{ fontSize: 10 }}
                    >
                      <SystemsCopy name="clear" />
                    </Button>
                  </Box>
                </Box>
              )
            })}
          </Group>
          <Button
            type="button"
            onClick={() => edit({ set: { [SYSTEMS_PATH]: null } })}
            sx={{
              fontSize: 10,
              maxWidth: '100%',
              whiteSpace: 'normal',
              textAlign: 'left',
              mb: 3,
            }}
          >
            <SystemsCopy name="all_unknown" />
          </Button>
        </fieldset>
        <Group name="coefficients" disclaimer>
          <Coefficients label={t('systems.coefficients')} />
        </Group>
        <Group name="legacy">
          <Box sx={{ color: '#555', mb: 3 }}>
            <SystemsCopy name="legacy_help" />
          </Box>
          {scalar('overrides.floor_area')}
          {scalar('overrides.heating_method', HEATING_METHOD_CODES)}
          <Box component="details">
            <Box component="summary" sx={{ cursor: 'pointer' }}>
              <SystemsCopy name="legacy_more" />
            </Box>
            {scalar(
              'overrides.heating_energy_source',
              HEATING_ENERGY_SOURCE_CODES
            )}
            {scalar('overrides.ventilation_type_id', [
              '0',
              '1',
              '2',
              '3',
              '4',
              '5',
              '6',
              '7',
              '8',
            ])}
            {scalar('overrides.ventilation_description')}
          </Box>
        </Group>
        {message(SYSTEMS_PATH)}
        {draft.error &&
          !['conflict', 'outcome-unknown'].includes(draft.mutation) && (
            <Box role="alert" sx={{ color: '#a32121', my: 2 }}>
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
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mt: 6 }}>
          <Button
            type="button"
            onClick={reset}
            disabled={draft.mutation === 'pending'}
            variant="outlined"
          >
            <SystemsCopy name="reset" />
          </Button>
          <Button
            type="button"
            onClick={discard}
            disabled={!status.dirty || draft.mutation === 'pending'}
          >
            <SystemsCopy name="discard" />
          </Button>
          <Button
            type="submit"
            disabled={!status.canSave || capability.blocked}
            variant="contained"
            sx={{ bgcolor: '#bce9b4', color: '#111' }}
          >
            <SystemsCopy name="save" />
          </Button>
        </Box>
      </Box>
    </Box>
  )
}
