import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Popover } from '@base-ui/react/popover'
import { useTranslate } from '@tolgee/react'

import { Box, toSxArray, type AppSxProps } from '#/common/style/theme'
import { ButtonBase, IconButton } from '#/components/common/Button'
import TText from '#/components/common/TText'

/** Also usable by a caller to defer start() until its initial target is ready. */
export const isOnboardingTargetAvailable = (
  anchor: HTMLElement | null
): anchor is HTMLElement => {
  if (!anchor?.isConnected || anchor.getClientRects().length === 0) return false
  const bounds = anchor.getBoundingClientRect()
  const style = window.getComputedStyle(anchor)
  return (
    bounds.width > 0 &&
    bounds.height > 0 &&
    style.visibility !== 'hidden' &&
    style.visibility !== 'collapse' &&
    !anchor.closest('[hidden], [inert]')
  )
}

type Navigation = {
  pageIndex: number
  pageCount: number
  isLast: boolean
  onNext: () => void
  onPreviousPage: () => void
}
type TipNavigation = {
  tipIndex: number
  tipCount: number
  onSelectTip: (tipIndex: number) => void
}
type Props = {
  open: boolean
  anchor: HTMLElement | null
  label: string
  children: React.ReactNode
  icon?: React.ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  align?: 'start' | 'center' | 'end'
  navigation?: Navigation
  tipNavigation?: TipNavigation
  onDismiss: () => void
  onTargetLost: () => void
  onTargetReady?: () => void
  dismissOnOutsideInteraction?: boolean
  returnFocus?: HTMLElement | null
  helpOwner?: string
  sx?: AppSxProps
}

/** Controlled nonmodal panel. Key by tip ID for focus entry on each new tip.
 * Route/session owners close or unmount it without restoring old-route focus.
 * Close/Escape/completion restore a still-connected anchor; pages retain focus.
 */
export const OnboardingPanel = ({
  open,
  anchor,
  label,
  children,
  icon,
  side = 'right',
  align = 'center',
  navigation,
  tipNavigation,
  onDismiss,
  onTargetLost,
  onTargetReady,
  dismissOnOutsideInteraction = false,
  returnFocus,
  helpOwner,
  sx,
}: Props) => {
  const { t } = useTranslate('avoin-map')
  const descriptionId = useId()
  const primaryRef = useRef<HTMLElement | null>(null)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const lost = useRef(false)
  const hadAnchor = useRef(false)
  const openerRef = useRef<HTMLElement | null>(null)
  const targetLostCallback = useRef(onTargetLost)
  targetLostCallback.current = onTargetLost
  const targetReadyCallback = useRef(onTargetReady)
  targetReadyCallback.current = onTargetReady
  const [validAnchor, setValidAnchor] = useState<HTMLElement | null>(null)
  const [positioner, setPositioner] = useState<HTMLElement | null>(null)
  const [positioned, setPositioned] = useState(false)
  const visibleTipNavigation =
    tipNavigation &&
    tipNavigation.tipCount > 1 &&
    tipNavigation.tipIndex >= 0 &&
    tipNavigation.tipIndex < tipNavigation.tipCount
      ? tipNavigation
      : null
  const showTipNavigation = !!visibleTipNavigation

  const reportTargetLost = useCallback(() => {
    if (lost.current) return
    lost.current = true
    setValidAnchor(null)
    targetLostCallback.current()
  }, [])

  useEffect(() => {
    if (!open) {
      lost.current = false
      hadAnchor.current = false
      setValidAnchor(null)
      return
    }
    const check = () => {
      if (isOnboardingTargetAvailable(anchor)) {
        if (!lost.current) {
          if (!hadAnchor.current) {
            openerRef.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null
          }
          hadAnchor.current = true
          setValidAnchor(anchor)
        }
      } else if (hadAnchor.current || anchor) {
        reportTargetLost()
      }
    }
    check()
    if (!anchor) {
      // Allow callback-ref registration to commit first. A missing target on a
      // later tip must still cancel instead of leaving an invisible active run.
      const frame = requestAnimationFrame(reportTargetLost)
      return () => cancelAnimationFrame(frame)
    }
    // Watch only this target and its ancestor chain: detach, display/visibility,
    // hidden/inert and ancestor removal, without a global discovery loop.
    const mutations = new MutationObserver(check)
    for (
      let node: HTMLElement | null = anchor;
      node;
      node = node.parentElement
    ) {
      mutations.observe(node, {
        childList: true,
        attributes: true,
        attributeFilter: ['style', 'class', 'hidden', 'inert'],
      })
    }
    const resize =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check)
    resize?.observe(anchor)
    // Media queries can change visibility without a DOM or target-size change.
    window.addEventListener('resize', check)
    return () => {
      mutations.disconnect()
      resize?.disconnect()
      window.removeEventListener('resize', check)
    }
  }, [open, anchor, reportTargetLost])

  useEffect(() => {
    setPositioned(false)
    if (!positioner || !open || !validAnchor) return
    let readyFrame: number | null = null
    let readyReported = false
    const check = () => {
      if (positioner.hasAttribute('data-anchor-hidden')) {
        if (readyFrame != null) cancelAnimationFrame(readyFrame)
        readyFrame = null
        reportTargetLost()
      } else if (positioner.style.getPropertyValue('--available-width')) {
        setPositioned(true)
        if (
          targetReadyCallback.current &&
          !readyReported &&
          readyFrame == null
        ) {
          readyFrame = requestAnimationFrame(() => {
            readyFrame = null
            if (
              positioner.hasAttribute('data-anchor-hidden') ||
              !positioner.style.getPropertyValue('--available-width')
            )
              return
            readyReported = true
            lost.current = false
            targetReadyCallback.current?.()
          })
        }
      }
    }
    const observer = new MutationObserver(check)
    observer.observe(positioner, {
      attributes: true,
      attributeFilter: ['style', 'data-anchor-hidden'],
    })
    check()
    return () => {
      observer.disconnect()
      if (readyFrame != null) cancelAnimationFrame(readyFrame)
    }
  }, [positioner, open, validAnchor, reportTargetLost])

  const restoreAnchorFocus = useCallback(() => {
    const canFocus = (element: HTMLElement | null): element is HTMLElement =>
      isOnboardingTargetAvailable(element) &&
      element.matches(
        'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex], [contenteditable="true"]'
      )
    const target = canFocus(returnFocus ?? null)
      ? returnFocus
      : canFocus(anchor)
        ? anchor
        : canFocus(openerRef.current)
          ? openerRef.current
          : null
    target?.focus({ preventScroll: true })
  }, [anchor, returnFocus])
  const dismiss = useCallback(
    (restoreFocus: boolean) => {
      if (restoreFocus) restoreAnchorFocus()
      onDismiss()
    },
    [onDismiss, restoreAnchorFocus]
  )

  return (
    <Popover.Root
      open={open && validAnchor === anchor && !!anchor}
      modal={false}
      onOpenChange={(nextOpen, details) => {
        if (nextOpen) return
        if (details.reason === 'escape-key') dismiss(true)
        else if (dismissOnOutsideInteraction) dismiss(false)
        else details.cancel()
      }}
    >
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchor}
          positionMethod="fixed"
          side={side}
          align={align}
          sideOffset={12}
          collisionPadding={10}
          arrowPadding={12}
          collisionAvoidance={{
            side: 'flip',
            align: 'shift',
            fallbackAxisSide: 'end',
          }}
          ref={setPositioner}
          render={
            <Box
              sx={{
                zIndex: (theme) => theme.zIndex.popup,
                '&[data-anchor-hidden]': { visibility: 'hidden' },
              }}
            />
          }
        >
          <Popover.Popup
            aria-label={label}
            aria-describedby={descriptionId}
            data-onboarding-owner={helpOwner}
            initialFocus={() => primaryRef.current ?? closeRef.current}
            finalFocus={false}
            data-testid={
              positioned
                ? 'onboarding-panel-ready'
                : 'onboarding-panel-positioning'
            }
            render={
              <Box
                sx={[
                  {
                    '--onboarding-background': '#f4f4f4',
                    width: 290,
                    boxSizing: 'border-box',
                    borderRadius: '5px',
                    backgroundColor: 'var(--onboarding-background)',
                    color: '#1c1b1f',
                    fontFamily: 'Arimo, sans-serif',
                    fontSize: '12px',
                    lineHeight: '18px',
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    outline: 'none',
                    '&:focus-visible': {
                      outline: '2px solid currentColor',
                      outlineOffset: 2,
                    },
                    '& [data-onboarding-content]': { p: '37px 35px 37px 42px' },
                    '& [data-onboarding-icon]': {
                      position: 'absolute',
                      top: 28,
                      left: 30,
                    },
                    ...(icon
                      ? {
                          '& [data-onboarding-content]': {
                            p: '37px 35px 36px 69px',
                          },
                        }
                      : {}),
                  },
                  ...toSxArray(sx),
                  {
                    maxWidth: 'min(calc(100vw - 20px), var(--available-width))',
                    maxHeight:
                      'min(calc(100dvh - 20px), var(--available-height))',
                    '& [data-onboarding-content]': {
                      minHeight: 0,
                      overflowY: 'auto',
                      overflowWrap: 'anywhere',
                    },
                  },
                ]}
              />
            }
          >
            <Popover.Arrow
              data-testid="onboarding-arrow"
              render={
                <Box
                  sx={{
                    position: 'absolute',
                    width: 24,
                    height: 9,
                    color: 'var(--onboarding-background)',
                    '& svg': { display: 'block', fill: 'currentColor' },
                    '&[data-side="right"], &[data-side="left"]': {
                      width: 9,
                      height: 24,
                      '& svg': {
                        position: 'absolute',
                        left: '-7.5px',
                        top: '7.5px',
                      },
                    },
                    '&[data-side="right"]': {
                      left: '-9px',
                      '& svg': { transform: 'rotate(-90deg)' },
                    },
                    '&[data-side="left"]': {
                      right: '-9px',
                      '& svg': { transform: 'rotate(90deg)' },
                    },
                    '&[data-side="bottom"]': { top: '-9px' },
                    '&[data-side="top"]': {
                      bottom: '-9px',
                      '& svg': { transform: 'rotate(180deg)' },
                    },
                  }}
                />
              }
            >
              <svg aria-hidden="true" viewBox="0 0 24 9" width="24" height="9">
                <path d="M0 9L12 0L24 9Z" />
              </svg>
            </Popover.Arrow>
            <IconButton
              ref={closeRef}
              data-onboarding-close=""
              aria-label={t('onboarding.close')}
              onClick={() => dismiss(true)}
              color="inherit"
              sx={{
                position: 'absolute',
                top: 10,
                right: 10,
                width: 32,
                minWidth: 32,
                height: 32,
                zIndex: 1,
              }}
            >
              <img
                src="/files/img/common/onboarding/close.svg"
                alt=""
                width="12"
                height="12"
              />
            </IconButton>
            {icon && (
              <Box data-onboarding-icon="" aria-hidden="true">
                {icon}
              </Box>
            )}
            <Box data-onboarding-content="" id={descriptionId}>
              {children}
            </Box>
            {(showTipNavigation || navigation) && (
              <Box
                data-onboarding-footer=""
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1,
                  px: '20px',
                  pb: showTipNavigation ? '14px' : '12px',
                  flexShrink: 0,
                }}
              >
                {showTipNavigation && (
                  <Box
                    data-onboarding-tip-controls=""
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      mx: 'auto',
                    }}
                  >
                    {Array.from(
                      { length: visibleTipNavigation.tipCount },
                      (_, tipIndex) => {
                        const active =
                          tipIndex === visibleTipNavigation.tipIndex
                        return (
                          <ButtonBase
                            key={tipIndex}
                            ref={active ? primaryRef : undefined}
                            type="button"
                            aria-label={t('onboarding.tip_position', {
                              current: tipIndex + 1,
                              total: visibleTipNavigation.tipCount,
                            })}
                            aria-current={active ? 'step' : undefined}
                            onClick={() =>
                              visibleTipNavigation.onSelectTip(tipIndex)
                            }
                            sx={{
                              width: active ? 28 : 24,
                              minWidth: active ? 28 : 24,
                              height: 32,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              borderRadius: '3px',
                            }}
                          >
                            <Box
                              component="span"
                              sx={{
                                width: active ? 20 : 8,
                                height: 8,
                                borderRadius: '5px',
                                backgroundColor: active ? '#000' : '#a0a0a0',
                                pointerEvents: 'none',
                              }}
                            />
                          </ButtonBase>
                        )
                      }
                    )}
                  </Box>
                )}
                {navigation && (
                  <Box
                    sx={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      gap: 1,
                    }}
                  >
                    {navigation.pageCount > 1 && (
                      <>
                        <Box
                          component="span"
                          role="status"
                          sx={{ mr: 'auto', fontSize: '11px' }}
                        >
                          <TText
                            ns="avoin-map"
                            keyName="onboarding.page_status"
                            params={{
                              current: navigation.pageIndex + 1,
                              total: navigation.pageCount,
                            }}
                          />
                        </Box>
                        <ButtonBase
                          aria-label={t('onboarding.previous_page')}
                          disabled={navigation.pageIndex === 0}
                          onClick={() => {
                            if (navigation.pageIndex === 1)
                              primaryRef.current?.focus()
                            navigation.onPreviousPage()
                          }}
                          sx={{ minHeight: 32, px: 1, borderRadius: '3px' }}
                        >
                          <TText
                            ns="avoin-map"
                            keyName="onboarding.previous_page"
                          />
                        </ButtonBase>
                      </>
                    )}
                    <ButtonBase
                      ref={showTipNavigation ? undefined : primaryRef}
                      aria-label={t(
                        navigation.isLast
                          ? 'onboarding.done'
                          : 'onboarding.next'
                      )}
                      onClick={() => {
                        if (navigation.isLast) restoreAnchorFocus()
                        navigation.onNext()
                      }}
                      sx={{
                        minHeight: 32,
                        px: 1,
                        border: '1px solid currentColor',
                        borderRadius: '3px',
                      }}
                    >
                      <TText
                        ns="avoin-map"
                        keyName={
                          navigation.isLast
                            ? 'onboarding.done'
                            : 'onboarding.next'
                        }
                      />
                    </ButtonBase>
                  </Box>
                )}
              </Box>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
