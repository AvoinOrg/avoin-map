import React, { ReactNode, useCallback, useMemo, useRef } from 'react'
import { Popover } from '@base-ui/react/popover'
import { useTranslate } from '@tolgee/react'

import { useMapStore, useUIStore } from '#/common/store'
import { useVisibleLayerGroupIds } from '#/common/hooks/map/useVisibleLayerGroupIds'
import { LayerOrderLevel, ListedLayerGroup } from '#/common/types/map'
import {
  getListedLayerMenuOrderLevel,
  isListedLayerGroup,
} from '#/common/utils/listedLayerGroups'
import { MapMenuState } from '#/common/types/state'
import { Layers } from '#/components/icons'
import { MapButton } from '../MapButton'
import {
  MapButtonMenuPlacement,
  MapButtonMenuPositioner,
  MapButtonMenuSurface,
  mapButtonMenuModal,
} from '../MapButtonMenu'
import LayerMenuContent from './LayerMenuContent'
import {
  useMapControlAnchorRef,
  useMapControlHelpEnabled,
} from '../MapControlAnchorContext'
import { useHelpOwnerBridge } from '#/components/common/HelpOwnerBridgeContext'

const LAYER_MENU_HELP_OWNERS = new Set([
  'zoom',
  'decade-from',
  'decade-only',
])

type ResolvedAnchorEl =
  | Element
  | {
      getBoundingClientRect: () => DOMRect
    }
  | null
type PositionAnchorResolver = () => ResolvedAnchorEl
type TriggerRenderProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'onClick'
> & {
  ref?: React.Ref<HTMLButtonElement>
  onClick?: React.MouseEventHandler<HTMLElement>
  color?: string
}

type Props = {
  isVertical: boolean
  shownLayerLevels: LayerOrderLevel[]
  mapMenuState: MapMenuState
  tooltipLabel: string
  headerLabel?: string
  icon?: React.ReactNode
  placement: MapButtonMenuPlacement
  popperOffset: [number, number]
  popperPadding: number
  resolveAnchorEl: (
    anchorRef: React.RefObject<HTMLButtonElement | null>
  ) => ResolvedAnchorEl
  paperSx?: React.ComponentProps<typeof MapButtonMenuSurface>['paperSx']
  listSx?: React.ComponentProps<typeof LayerMenuContent>['listSx']
  menuZIndex?: MapLayerButtonMenuZIndex
  scrollMaxHeight?: string
}

export type MapLayerButtonMenuZIndex = React.ComponentProps<
  typeof MapButtonMenuPositioner
>['zIndex']

export type MapLayerButtonProps = {
  shownLayerLevels: LayerOrderLevel[]
  mapMenuState: MapMenuState
  tooltipLabel: string
  headerLabel?: string
  icon?: ReactNode
}

const MapLayerButtonBase = ({
  isVertical,
  shownLayerLevels,
  mapMenuState,
  tooltipLabel,
  headerLabel,
  icon,
  placement,
  popperOffset,
  popperPadding,
  resolveAnchorEl,
  paperSx,
  listSx,
  menuZIndex = (theme) => theme.zIndex.drawer + 3,
  scrollMaxHeight,
}: Props) => {
  const listedLayerGroups = useMapStore((state) => state.listedLayerGroups)
  const toggleLayerGroup = useMapStore((state) => state.toggleLayerGroup)
  const setLayerGroupOpacity = useMapStore(
    (state) => state.setLayerGroupOpacity
  )
  const visibleLayerGroupIds = useVisibleLayerGroupIds()
  const activeMapMenu = useUIStore((state) => state.activeMapMenu)
  const setMapMenuState = useUIStore((state) => state.setMapMenuState)
  const mapHelpEnabled = useMapControlHelpEnabled()
  const activeHelpOwner = useHelpOwnerBridge()?.activeOwner ?? null
  const layerMenuHelpActive =
    mapHelpEnabled &&
    mapMenuState === 'backgroundOverlayLayers' &&
    activeHelpOwner != null &&
    LAYER_MENU_HELP_OWNERS.has(activeHelpOwner)
  const anchorRef = useRef<HTMLButtonElement>(null)
  const registerOverlayLayersAnchor = useMapControlAnchorRef('overlay-layers')
  const triggerRefRef = useRef<React.Ref<HTMLButtonElement> | undefined>(
    undefined
  )
  const setTriggerAnchor = useCallback(
    (node: HTMLButtonElement | null) => {
      anchorRef.current = node
      if (mapMenuState === 'backgroundOverlayLayers') {
        registerOverlayLayersAnchor(node)
      }
      const triggerRef = triggerRefRef.current
      if (typeof triggerRef === 'function') triggerRef(node)
      else if (triggerRef) {
        ;(
          triggerRef as React.MutableRefObject<HTMLButtonElement | null>
        ).current = node
      }
    },
    [mapMenuState, registerOverlayLayersAnchor]
  )
  const { t } = useTranslate('avoin-map')
  const opacityLabel = t('map.menus.layer_opacity')

  const isActive = useMemo(() => {
    return activeMapMenu === mapMenuState
  }, [activeMapMenu, mapMenuState])

  const filteredLayerGroups = useMemo(() => {
    return listedLayerGroups.filter((layerGroup) =>
      shownLayerLevels.includes(getListedLayerMenuOrderLevel(layerGroup))
    )
  }, [listedLayerGroups, shownLayerLevels])

  const handleOpacityChange = useCallback(
    (layerGroupId: string, nextOpacity: number) => {
      void setLayerGroupOpacity(layerGroupId, nextOpacity, { skipQueue: true })
    },
    [setLayerGroupOpacity]
  )

  const handleToggle = () => {
    setMapMenuState(mapMenuState, !isActive)
  }

  const resolvePositionAnchor = useCallback<PositionAnchorResolver>(
    () => (isActive ? resolveAnchorEl(anchorRef) : null),
    [isActive, resolveAnchorEl]
  )

  const handleCloseMenu = () => {
    setMapMenuState(mapMenuState, false)
  }

  const isEventFromActiveHint = (target: EventTarget | null) => {
    const hint =
      target instanceof Element
        ? target.closest('[data-onboarding-owner]')
        : null
    return hint?.getAttribute('data-onboarding-owner') === activeHelpOwner
  }

  const handleMenuKeyDownCapture: React.KeyboardEventHandler<HTMLElement> = (
    event
  ) => {
    if (
      event.key !== 'Escape' ||
      !layerMenuHelpActive ||
      isEventFromActiveHint(event.target) ||
      !(event.target instanceof Node) ||
      !event.currentTarget.contains(event.target)
    )
      return

    // Base UI leaves a parent popover open while any nested popover is open.
    // Close this menu directly when Escape came from another overlay control.
    event.stopPropagation()
    setMapMenuState(mapMenuState, false)
  }

  const handleOpenChange: NonNullable<
    React.ComponentProps<typeof Popover.Root>['onOpenChange']
  > = (nextOpen, details) => {
    if (
      !nextOpen &&
      details.reason === 'escape-key' &&
      layerMenuHelpActive &&
      isEventFromActiveHint(details.event.target)
    ) {
      // The nested help panel owns this Escape. Keep the layer menu open while
      // Base UI dismisses only that focused panel.
      details.cancel()
      return
    }
    setMapMenuState(mapMenuState, nextOpen)
  }

  return (
    <Popover.Root
      open={isActive}
      onOpenChange={handleOpenChange}
      modal={mapButtonMenuModal}
    >
      <Popover.Trigger
        key="map-layer-button-trigger"
        render={(triggerProps) => {
          const {
            color: ignoredColor,
            onClick: triggerOnClick,
            ref: triggerRef,
            ...resolvedTriggerProps
          } = triggerProps as TriggerRenderProps
          void ignoredColor
          triggerRefRef.current = triggerRef

          return (
            <MapButton
              {...resolvedTriggerProps}
              onClick={(event) => {
                handleToggle()
                triggerOnClick?.(event)
              }}
              ref={setTriggerAnchor}
              size="small"
              tooltip={tooltipLabel}
              isVertical={isVertical}
              aria-haspopup="menu"
              aria-expanded={isActive ? 'true' : undefined}
              sx={{
                backgroundColor: isActive ? 'neutral.main' : 'neutral.light',
              }}
            >
              {icon || <Layers />}
            </MapButton>
          )
        }}
      />
      <MapButtonMenuPositioner
        key="map-layer-button-positioner"
        anchor={resolvePositionAnchor}
        isVertical={isVertical}
        placement={placement}
        alignOffset={popperOffset[0]}
        sideOffset={popperOffset[1]}
        collisionPadding={popperPadding}
        zIndex={menuZIndex}
      >
        <MapButtonMenuSurface
          isVertical={isVertical}
          paperSx={[
            {
              maxWidth: `calc(100vw - 78px)`,
              maxHeight: isVertical
                ? `calc(100vh - 32px)`
                : 'calc(100vh - 78px)',
              overflow: 'hidden',
              p: 0,
              backgroundColor: isVertical
                ? 'neutral.light'
                : 'rgba(246, 244, 244, 0.9)',
              borderRadius: '0.3125rem',
              display: 'flex',
              flexDirection: 'column',
              width: 'fit-content',
            },
            ...(Array.isArray(paperSx) ? paperSx : [paperSx]),
          ]}
          initialFocus={false}
          finalFocus={false}
        >
          <LayerMenuContent
            headerLabel={headerLabel}
            items={filteredLayerGroups}
            visibleLayerGroupIds={visibleLayerGroupIds}
            opacityLabel={opacityLabel}
            onOpacityChange={handleOpacityChange}
            onToggleLayer={(layerGroup: ListedLayerGroup) => {
              if (isListedLayerGroup(layerGroup)) {
                toggleLayerGroup(layerGroup.id, layerGroup.addOptions)
              }
            }}
            onClose={handleCloseMenu}
            onKeyDownCapture={handleMenuKeyDownCapture}
            listSx={listSx}
            scrollMaxHeight={scrollMaxHeight}
          />
        </MapButtonMenuSurface>
      </MapButtonMenuPositioner>
    </Popover.Root>
  )
}

export default MapLayerButtonBase
