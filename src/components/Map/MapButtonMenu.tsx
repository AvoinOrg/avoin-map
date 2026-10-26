import React, { useEffect, useState, ReactElement } from 'react'
import { Popover } from '@base-ui/react/popover'

import {
  Box,
  toSxArray,
  type AppSxProps,
  type AppTheme,
} from '#/common/style/theme/system'
import { MapButtonProps } from './MapButton'

type MenuContentRenderer = (helpers: {
  closeMenu: () => void
}) => React.ReactNode
type PopoverPositionerProps = React.ComponentProps<typeof Popover.Positioner>
type PopoverSide = 'top' | 'bottom' | 'left' | 'right'
type PopoverAlign = NonNullable<PopoverPositionerProps['align']>
type AppSxItem = Exclude<NonNullable<AppSxProps>, readonly unknown[]>
type TriggerRenderProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'onClick'
> & {
  ref?: React.Ref<HTMLButtonElement>
  onClick?: React.MouseEventHandler<HTMLElement>
  color?: string
}

export type MapButtonMenuPlacement =
  | PopoverSide
  | `${PopoverSide}-${PopoverAlign}`

type MapButtonMenuProps = {
  children: ReactElement<MapButtonProps>
  menuContent?: React.ReactNode | MenuContentRenderer
  isVertical: boolean
  placement?: MapButtonMenuPlacement
  paperSx?: AppSxProps
  popperSx?: AppSxProps
  defaultOpen?: boolean
}

const toMapMenuSxArray = (sx?: AppSxProps) => toSxArray(sx) as AppSxItem[]

const assignRef = <TElement,>(
  ref: React.Ref<TElement> | undefined,
  value: TElement | null
) => {
  if (!ref) return
  if (typeof ref === 'function') {
    ref(value)
    return
  }
  ;(ref as React.MutableRefObject<TElement | null>).current = value
}

export const getMapButtonMenuPlacement = ({
  placement,
  fallback,
}: {
  placement?: MapButtonMenuPlacement
  fallback: MapButtonMenuPlacement
}): { side: PopoverSide; align: PopoverAlign } => {
  const [side, align = 'center'] = (placement ?? fallback).split('-') as [
    PopoverSide,
    PopoverAlign?,
  ]

  return { side, align }
}

export const getMapButtonMenuSurfaceSx =
  ({ isVertical }: { isVertical: boolean }) =>
  (theme: AppTheme) => ({
    maxWidth: 'calc(100vw - 78px)',
    maxHeight: isVertical ? 'calc(100vh - 32px)' : 'calc(100vh - 78px)',
    overflowY: 'auto',
    p: '1rem',
    backgroundColor: isVertical
      ? theme.palette.neutral.light
      : 'rgba(246, 244, 244, 0.9)',
    borderRadius: '0.3125rem',
    width: 'fit-content',
    boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.18)',
    outline: 0,
  })

export const getMapButtonMenuPositionerSx =
  (zIndex: (theme: AppTheme) => number) => (theme: AppTheme) => ({
    zIndex: zIndex(theme),
  })

export { assignRef as assignMapButtonMenuRef }

const renderMapButtonMenuPopup = ({
  children,
  isVertical,
  paperSx,
  initialFocus,
  finalFocus,
}: {
  children: React.ReactNode
  isVertical: boolean
  paperSx?: AppSxProps
  initialFocus?: React.ComponentProps<typeof Popover.Popup>['initialFocus']
  finalFocus?: React.ComponentProps<typeof Popover.Popup>['finalFocus']
}) => (
  <Popover.Popup
    initialFocus={initialFocus}
    finalFocus={finalFocus}
    render={(popupProps) => {
      const { children: ignoredPopupChildren, ...surfaceProps } = popupProps
      void ignoredPopupChildren

      return (
        <Box
          {...surfaceProps}
          role={undefined}
          data-slot="map-button-menu-surface"
          sx={[
            getMapButtonMenuSurfaceSx({ isVertical }),
            ...toMapMenuSxArray(paperSx),
          ]}
        >
          <Box
            key="map-button-menu-content"
            data-slot="map-button-menu-content"
          >
            {children}
          </Box>
        </Box>
      )
    }}
  />
)

export const MapButtonMenuSurface = renderMapButtonMenuPopup

export const mapButtonMenuCollisionAvoidance = {
  side: 'none',
  align: 'shift',
  fallbackAxisSide: 'none',
} as const

export const mapButtonMenuCollisionPadding = 16

export const mapButtonMenuOffset = 8

export const mapButtonMenuVerticalPlacement = 'left-end' as const
export const mapButtonMenuHorizontalPlacement = 'bottom-start' as const

export const mapButtonStickyVerticalPlacement = 'bottom-end' as const
export const mapButtonStickyHorizontalPlacement = 'bottom-start' as const

export const mapButtonMenuPositionMethod = 'absolute' as const

export const mapButtonMenuModal = false

export const MapButtonMenuPositioner = ({
  children,
  isVertical,
  placement,
  popperSx,
  zIndex,
  sideOffset = mapButtonMenuOffset,
  alignOffset,
  collisionPadding = mapButtonMenuCollisionPadding,
  anchor,
}: {
  children: React.ReactNode
  isVertical: boolean
  placement?: MapButtonMenuPlacement
  popperSx?: AppSxProps
  zIndex: (theme: AppTheme) => number
  sideOffset?: number
  alignOffset?: number
  collisionPadding?: number
  anchor?: PopoverPositionerProps['anchor']
}) => {
  const { side, align } = getMapButtonMenuPlacement({
    placement,
    fallback: isVertical
      ? mapButtonMenuVerticalPlacement
      : mapButtonMenuHorizontalPlacement,
  })

  return (
    <Popover.Portal>
      <Popover.Positioner
        anchor={anchor}
        side={side}
        align={align}
        sideOffset={sideOffset}
        alignOffset={alignOffset}
        collisionAvoidance={mapButtonMenuCollisionAvoidance}
        collisionPadding={collisionPadding}
        positionMethod={mapButtonMenuPositionMethod}
        render={(positionerProps) => {
          const {
            children: ignoredPositionerChildren,
            ...resolvedPositionerProps
          } = positionerProps
          void ignoredPositionerChildren

          return (
            <Box
              {...resolvedPositionerProps}
              data-slot="map-button-menu-positioner"
              sx={[
                getMapButtonMenuPositionerSx(zIndex),
                ...toMapMenuSxArray(popperSx),
              ]}
            >
              {children}
            </Box>
          )
        }}
      />
    </Popover.Portal>
  )
}

// Keep composed refs stable while the menu rerenders. Callback-ref consumers
// (including applet-neutral anchor registration) must not detach on every render.
const MapButtonMenuTrigger = ({
  children,
  triggerProps,
  childDisabled,
  open,
}: {
  children: ReactElement<MapButtonProps>
  triggerProps: TriggerRenderProps
  childDisabled: boolean
  open: boolean
}) => {
  const {
    color: ignoredColor,
    onClick: triggerOnClick,
    ref: triggerRef,
    ...props
  } = triggerProps
  void ignoredColor
  const childRef = (
    children.props as MapButtonProps & React.RefAttributes<HTMLButtonElement>
  ).ref
  const ref = React.useCallback(
    (node: HTMLButtonElement | null) => {
      assignRef(triggerRef, node)
      assignRef(childRef, node)
    },
    [triggerRef, childRef]
  )
  return React.cloneElement(
    children as ReactElement<
      MapButtonProps & React.RefAttributes<HTMLButtonElement>
    >,
    {
      ...props,
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        children.props.onClick?.(event)
        if (!childDisabled) triggerOnClick?.(event)
      },
      ref,
      'aria-haspopup': 'menu',
      'aria-expanded': open ? 'true' : undefined,
    }
  )
}

export const MapButtonMenu = ({
  children,
  menuContent,
  isVertical,
  placement,
  paperSx,
  popperSx,
  defaultOpen = false,
}: MapButtonMenuProps) => {
  const [open, setOpen] = useState(defaultOpen)
  const closeMenu = React.useCallback(() => setOpen(false), [])
  const resolvedMenuContent =
    typeof menuContent === 'function' ? menuContent({ closeMenu }) : menuContent

  const hasMenuContent = React.Children.count(resolvedMenuContent) > 0
  const childDisabled = Boolean(children.props.disabled)

  useEffect(() => {
    if (!hasMenuContent && open) {
      const timeoutId = window.setTimeout(() => setOpen(false), 0)
      return () => window.clearTimeout(timeoutId)
    }
  }, [hasMenuContent, open])

  useEffect(() => {
    if (childDisabled && open) {
      const timeoutId = window.setTimeout(() => setOpen(false), 0)
      return () => window.clearTimeout(timeoutId)
    }
  }, [childDisabled, open])

  if (!hasMenuContent) {
    return children
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen && (childDisabled || !hasMenuContent)) {
      return
    }
    setOpen(nextOpen)
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={handleOpenChange}
      modal={mapButtonMenuModal}
    >
      <Popover.Trigger
        key="map-button-menu-trigger"
        disabled={childDisabled}
        render={(triggerProps) => (
          <MapButtonMenuTrigger
            triggerProps={triggerProps as TriggerRenderProps}
            childDisabled={childDisabled}
            open={open}
          >
            {children}
          </MapButtonMenuTrigger>
        )}
      />
      <MapButtonMenuPositioner
        key="map-button-menu-positioner"
        isVertical={isVertical}
        placement={placement}
        popperSx={popperSx}
        zIndex={(theme) => theme.zIndex.drawer + 3}
      >
        <MapButtonMenuSurface isVertical={isVertical} paperSx={paperSx}>
          {resolvedMenuContent}
        </MapButtonMenuSurface>
      </MapButtonMenuPositioner>
    </Popover.Root>
  )
}
