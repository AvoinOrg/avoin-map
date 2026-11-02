import { Select as BaseSelect } from '@base-ui/react/select'
import React, { type ReactNode } from 'react'

import { Box, type AppSxProps, toSxArray } from '#/common/style/theme/system'
import { getSharedPillNegativeMarginsSx } from '#/common/style/theme/constants'
import {
  DROP_DOWN_SELECT_ICON_SX,
  DROP_DOWN_SELECT_LIST_SX,
  DROP_DOWN_SELECT_POPUP_SX,
  DROP_DOWN_SELECT_POSITIONER_SX,
  DROP_DOWN_SELECT_TRIGGER_SX,
} from '#/components/common/DropDownSelect'
import TText from '#/components/common/TText'
import Checkbox from '#/components/icons/Checkbox'

const SELECTED_OPTION_INDICATOR_SRC =
  '/files/img/common/drop-down-multi-select-selected.png'

export type DropDownMultiSelectOption = {
  value: string
  label: ReactNode
  ariaLabel?: string
  leading?: ReactNode
  trailing?: ReactNode
}

export type DropDownMultiSelectChangeEvent = {
  target: {
    value: string[]
  }
  nativeEvent?: Event
}

export type DropDownMultiValueChangeEvent = DropDownMultiSelectChangeEvent

type ComponentSxArrayItem = Exclude<NonNullable<AppSxProps>, readonly unknown[]>

type Props = {
  value: string[]
  options: DropDownMultiSelectOption[]
  onChange: (event: DropDownMultiSelectChangeEvent) => void
  ariaLabel?: string
  ariaDescribedby?: string
  ariaInvalid?: boolean
  id?: string
  label?: ReactNode
  /** Omit for the translated default; null suppresses the hint. */
  hint?: ReactNode
  placeholder?: ReactNode
  renderValue?: (
    selected: string[],
    selectedOptions: DropDownMultiSelectOption[]
  ) => ReactNode
  renderOptionContent?: (
    option: DropDownMultiSelectOption,
    selected: boolean
  ) => ReactNode
  sx?: AppSxProps
  selectSx?: AppSxProps
  menuPaperSx?: AppSxProps
  menuItemSx?: AppSxProps
  checkboxSx?: AppSxProps
  iconSx?: AppSxProps
  disabled?: boolean
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  applyNegativeMargins?: boolean
}

const toComponentSxArray = (sx?: AppSxProps) =>
  toSxArray(sx) as ComponentSxArrayItem[]

const getOptionLabel = (option: DropDownMultiSelectOption) =>
  typeof option.label === 'string' ? option.label : option.value

const getSelectedContent = ({
  value,
  selectedOptions,
  placeholder,
  renderValue,
}: {
  value: string[]
  selectedOptions: DropDownMultiSelectOption[]
  placeholder?: ReactNode
  renderValue?: Props['renderValue']
}) => {
  if (renderValue) {
    return renderValue(value, selectedOptions)
  }

  if (selectedOptions.length === 0) {
    return (
      <Box
        component="span"
        sx={{
          display: 'inline-block',
          minWidth: 0,
          maxWidth: '100%',
          px: placeholder ? '10px' : 0,
          borderRadius: '8px',
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
          backgroundColor: placeholder ? '#000' : 'transparent',
          color: '#f0f0f1',
          fontSize: '0.625rem',
          lineHeight: '1.125rem',
          fontWeight: 700,
          letterSpacing: '0.1em',
        }}
      >
        {placeholder}
      </Box>
    )
  }

  return (
    <Box
      component="span"
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '4px',
        minWidth: 0,
        width: '100%',
      }}
    >
      {selectedOptions.map((option) => (
        <Box
          component="span"
          key={option.value}
          data-slot="selected-tag"
          sx={{
            display: 'inline-block',
            maxWidth: '100%',
            minWidth: 0,
            px: '10px',
            borderRadius: '8px',
            backgroundColor: '#000',
            color: '#f0f0f1',
            fontSize: '0.625rem',
            lineHeight: '1.125rem',
            fontWeight: 700,
            letterSpacing: '0.1em',
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
          }}
        >
          {option.label}
        </Box>
      ))}
    </Box>
  )
}

const DropDownMultiSelect = ({
  value,
  options,
  onChange,
  ariaLabel,
  ariaDescribedby,
  ariaInvalid,
  id,
  label,
  hint,
  placeholder,
  renderValue,
  renderOptionContent,
  sx,
  selectSx,
  menuPaperSx,
  menuItemSx,
  checkboxSx,
  iconSx,
  disabled,
  open,
  defaultOpen,
  onOpenChange,
  applyNegativeMargins = false,
}: Props) => {
  const instanceId = React.useId()
  const labelId = `${instanceId}-label`
  const hintId = `${instanceId}-hint`
  const hasLabel = label != null && label !== false && label !== ''
  const resolvedHint =
    hint === undefined ? (
      <TText ns="avoin-map" keyName="dropdown.multi_select.hint" />
    ) : (
      hint
    )
  const hasHint =
    resolvedHint != null && resolvedHint !== false && resolvedHint !== ''
  const effectiveDisabled = disabled || options.length === 0
  const openIsControlled = open !== undefined
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(
    !effectiveDisabled && (defaultOpen ?? false)
  )
  const resolvedOpen = openIsControlled ? open : uncontrolledOpen

  const setResolvedOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (nextOpen && effectiveDisabled) return
      if (!openIsControlled) {
        setUncontrolledOpen(nextOpen)
      }

      onOpenChange?.(nextOpen)
    },
    [openIsControlled, onOpenChange, effectiveDisabled]
  )

  React.useEffect(() => {
    if (effectiveDisabled && resolvedOpen) setResolvedOpen(false)
  }, [effectiveDisabled, resolvedOpen, setResolvedOpen])

  const selectedOptions = options.filter((option) =>
    value.includes(option.value)
  )

  const selectedContent = getSelectedContent({
    value,
    selectedOptions,
    placeholder,
    renderValue,
  })

  return (
    <Box
      sx={[
        {
          width: '100%',
          minWidth: 0,
          position: 'relative',
          borderRadius: '10px',
        },
        ...toComponentSxArray(sx),
      ]}
    >
      {(hasLabel || hasHint) && (
        <Box
          data-slot="multi-select-header"
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: '0.5rem',
            px: '0.75rem',
            mb: '4px',
            minWidth: 0,
          }}
        >
          {hasLabel && (
            <Box
              component="span"
              id={labelId}
              sx={{
                fontSize: '0.625rem',
                fontWeight: 700,
                lineHeight: '1.125rem',
                letterSpacing: '0.1em',
                overflowWrap: 'anywhere',
              }}
            >
              {label}
            </Box>
          )}
          {hasHint && (
            <Box
              component="span"
              id={hintId}
              sx={{
                ml: 'auto',
                fontSize: '0.5rem',
                fontWeight: 400,
                lineHeight: '0.75rem',
                letterSpacing: '0.1em',
                textAlign: 'right',
                overflowWrap: 'anywhere',
              }}
            >
              {resolvedHint}
            </Box>
          )}
        </Box>
      )}
      <BaseSelect.Root<string, true>
        multiple
        modal={false}
        value={value}
        disabled={effectiveDisabled}
        open={!effectiveDisabled && resolvedOpen}
        onOpenChange={(nextOpen) => {
          setResolvedOpen(nextOpen)
        }}
        onValueChange={(nextValue, eventDetails) => {
          onChange({
            target: { value: Array.isArray(nextValue) ? nextValue : [] },
            nativeEvent: eventDetails.event,
          })
        }}
      >
        <BaseSelect.Trigger
          aria-label={ariaLabel}
          aria-labelledby={!ariaLabel && hasLabel ? labelId : undefined}
          aria-describedby={
            [ariaDescribedby, hasHint ? hintId : undefined]
              .filter(Boolean)
              .join(' ') || undefined
          }
          aria-invalid={ariaInvalid || undefined}
          id={id}
          render={(triggerProps, triggerState) => (
            <Box
              component="button"
              {...triggerProps}
              className={[triggerProps.className, 'MuiOutlinedInput-root']
                .filter(Boolean)
                .join(' ')}
              data-slot="trigger"
              data-popup-open={triggerState.open ? '' : undefined}
              sx={[
                DROP_DOWN_SELECT_TRIGGER_SX,
                {
                  cursor: effectiveDisabled ? 'default' : 'pointer',
                  height: 'auto',
                  minHeight: '22px',
                  borderRadius: '10px',
                  bgcolor: '#f0f0f0',
                  boxShadow: 'none',
                  '& .MuiOutlinedInput-notchedOutline': {
                    borderRadius: '10px',
                    borderColor: 'transparent',
                  },
                  '& .MuiSelect-select': {
                    minHeight: '18px',
                    py: '2px',
                    pl: '5px',
                    pr: '30px',
                    whiteSpace: 'normal',
                    overflow: 'visible',
                    boxSizing: 'border-box',
                  },
                },
                ...(applyNegativeMargins
                  ? [getSharedPillNegativeMarginsSx()]
                  : []),
                ...toComponentSxArray(selectSx),
              ]}
            >
              <Box
                component="span"
                className="MuiSelect-select"
                data-slot="value"
              >
                {selectedContent}
              </Box>
              <BaseSelect.Icon
                render={(iconProps, iconState) => (
                  <Box
                    component="span"
                    {...iconProps}
                    className={[
                      iconProps.className,
                      'MuiSelect-icon',
                      iconState.open ? 'MuiSelect-iconOpen' : undefined,
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    data-slot="icon"
                    sx={[
                      DROP_DOWN_SELECT_ICON_SX,
                      {
                        transform: iconState.open
                          ? 'translateY(-50%) rotate(180deg)'
                          : 'translateY(-50%)',
                      },
                      ...toComponentSxArray(iconSx),
                    ]}
                  >
                    <img
                      src="/files/img/common/tag-dropdown-chevron.svg"
                      alt=""
                      style={{
                        display: 'block',
                        opacity: effectiveDisabled ? 0.35 : 1,
                      }}
                    />
                  </Box>
                )}
              />
              <Box
                component="span"
                className="MuiOutlinedInput-notchedOutline"
                aria-hidden="true"
              />
            </Box>
          )}
        />

        {!effectiveDisabled && (
          <BaseSelect.Portal>
            <BaseSelect.Positioner
              align="start"
              side="bottom"
              sideOffset={4}
              alignItemWithTrigger={false}
              render={(positionerProps) => (
                <Box {...positionerProps} sx={DROP_DOWN_SELECT_POSITIONER_SX} />
              )}
            >
              <BaseSelect.Popup
                render={(popupProps) => (
                  <Box
                    {...popupProps}
                    data-slot="popup"
                    sx={[
                      DROP_DOWN_SELECT_POPUP_SX,
                      ...toComponentSxArray(menuPaperSx),
                    ]}
                  />
                )}
              >
                <BaseSelect.List
                  render={(listProps) => (
                    <Box
                      {...listProps}
                      data-slot="list"
                      sx={DROP_DOWN_SELECT_LIST_SX}
                    />
                  )}
                >
                  {options.map((option) => {
                    const fallbackLabel = getOptionLabel(option)
                    const ariaOptionLabel = option.ariaLabel ?? fallbackLabel

                    return (
                      <BaseSelect.Item
                        key={option.value}
                        value={option.value}
                        label={fallbackLabel}
                        aria-label={ariaOptionLabel}
                        render={(itemProps, itemState) => (
                          <Box
                            {...itemProps}
                            data-slot="option"
                            data-selected={itemState.selected ? '' : undefined}
                            sx={[
                              {
                                m: 0,
                                px: 1.5,
                                py: 1,
                                minHeight: '2rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.375rem',
                                cursor: 'default',
                                userSelect: 'none',
                                outline: 0,
                                '&[data-highlighted], &:hover, &:focus-visible':
                                  {
                                    backgroundColor: 'rgba(44, 142, 116, 0.08)',
                                  },
                              },
                              ...toComponentSxArray(menuItemSx),
                            ]}
                          >
                            {renderOptionContent ? (
                              renderOptionContent(option, itemState.selected)
                            ) : (
                              <>
                                <BaseSelect.ItemIndicator
                                  keepMounted
                                  render={(indicatorProps, indicatorState) => {
                                    const indicatorRootProps = {
                                      ...indicatorProps,
                                      children: undefined,
                                    }

                                    return (
                                      <Box
                                        component="span"
                                        {...indicatorRootProps}
                                        aria-hidden="true"
                                        data-selected={
                                          indicatorState.selected
                                            ? ''
                                            : undefined
                                        }
                                        sx={[
                                          {
                                            width: '1.5rem',
                                            height: '1.5rem',
                                            mr: '0.25rem',
                                            flexBasis: '1.5rem',
                                            flexGrow: 0,
                                            flexShrink: 0,
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            lineHeight: 0,
                                            color: '#A0A0A0',
                                          },
                                          ...toComponentSxArray(checkboxSx),
                                        ]}
                                      >
                                        {indicatorState.selected ? (
                                          <img
                                            src={SELECTED_OPTION_INDICATOR_SRC}
                                            alt=""
                                            data-slot="selected-option-indicator"
                                            style={{
                                              width: '1.5rem',
                                              height: '1.5rem',
                                              display: 'block',
                                              objectFit: 'contain',
                                            }}
                                          />
                                        ) : (
                                          <Checkbox
                                            data-slot="unselected-option-indicator"
                                            sx={{
                                              width: '1.5rem',
                                              height: '1.5rem',
                                              display: 'block',
                                            }}
                                          />
                                        )}
                                      </Box>
                                    )
                                  }}
                                />

                                {option.leading}

                                <Box
                                  component="span"
                                  sx={{
                                    flex: 1,
                                    minWidth: 0,
                                    fontSize: '0.6875rem',
                                    lineHeight: '1rem',
                                    letterSpacing: '0.04em',
                                    color: '#111111',
                                  }}
                                >
                                  {option.label}
                                </Box>

                                {option.trailing}
                              </>
                            )}
                          </Box>
                        )}
                      />
                    )
                  })}
                </BaseSelect.List>
              </BaseSelect.Popup>
            </BaseSelect.Positioner>
          </BaseSelect.Portal>
        )}
      </BaseSelect.Root>
    </Box>
  )
}

export default DropDownMultiSelect
