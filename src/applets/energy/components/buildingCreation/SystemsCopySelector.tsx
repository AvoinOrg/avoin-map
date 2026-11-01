import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react'
import { useTranslate } from '@tolgee/react'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import DropDownSelect from '#/components/common/DropDownSelect'
import TText from '#/components/common/TText'
import type { CreationController } from 'applets/energy/common/buildingCreation/controller'
import { SystemsCopySession } from 'applets/energy/common/buildingCreation/systems/copySession'
import { useSavedBuildingsList } from 'applets/energy/common/savedBuildings/queries'
import { useSavedBuildings } from 'applets/energy/common/savedBuildings/SavedBuildingsProvider'
import { SavedBuildingError } from 'applets/energy/common/savedBuildings/errors'
import type { SavedBuildingSummary } from 'applets/energy/common/savedBuildings/schema'

const Copy = ({
  name,
  params,
}: {
  name: string
  params?: Record<string, string>
}) => (
  <TText ns="energiakartta" keyName={`systems.copy.${name}`} params={params} />
)

// Auth/controller/key lifetime is also a destination-navigation fence: A→B→A
// creates a fresh shortcut even when the existing destination draft is reused.
export const SystemsCopySelector = ({
  controller,
  buildingKey,
}: {
  controller: CreationController
  buildingKey: string
}) => {
  const { scope } = useSavedBuildings()
  return scope === controller.scope ? (
    <CopySelector
      key={buildingKey}
      controller={controller}
      buildingKey={buildingKey}
    />
  ) : null
}

const CopySelector = ({
  controller,
  buildingKey,
}: {
  controller: CreationController
  buildingKey: string
}) => {
  const { t } = useTranslate('energiakartta')
  const list = useSavedBuildingsList({ limit: 20 })
  const session = useMemo(
    () => new SystemsCopySession(controller, buildingKey),
    [controller, buildingKey]
  )
  useLayoutEffect(() => session.connect(), [session])
  const state = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot
  )
  const id = useId()
  const keep = useRef<HTMLButtonElement>(null)
  const confirming = state.kind === 'confirm'
  useLayoutEffect(() => {
    if (confirming) keep.current?.focus()
  }, [confirming])
  const restoreFocus = () => document.getElementById(`${id}-select`)?.focus()
  const cancel = () => {
    session.cancel()
    restoreFocus()
  }
  const destinationId = controller.get(buildingKey)?.baseline?.document.saved_id
  const items = list.items.filter(
    (item) =>
      item.building_key !== buildingKey && item.saved_id !== destinationId
  )
  const source = 'source' in state ? state.source : null
  const address = (item: SavedBuildingSummary) =>
    item.base_status === 'available'
      ? item.current_summary?.address_fin
      : item.last_known_summary.address_fin
  const title = (item: SavedBuildingSummary) =>
    item.display_name ?? address(item) ?? item.building_key
  const label = (item: SavedBuildingSummary) =>
    [title(item), item.display_name ? address(item) : null, item.building_key]
      .filter((part) => part != null)
      .join(' · ')
  const options = items.map((item) => ({
    value: item.saved_id,
    label: label(item),
  }))
  const error =
    list.error instanceof SavedBuildingError
      ? list.error.kind
      : list.error
        ? 'unavailable'
        : null
  const errorKey = (kind: string) =>
    [
      'forbidden',
      'not-found',
      'invalid-request',
      'unauthenticated',
      'configuration',
      'contract',
      'network',
      'personal-document-version-conflict',
      'personal-schema-upgrade-required',
      'purpose-catalog-unavailable',
    ].includes(kind)
      ? kind
      : 'unavailable'
  const selected =
    source && items.some((item) => item.saved_id === source.saved_id)
      ? source.saved_id
      : ''
  const busy = state.kind === 'loading'
  return (
    <Box
      data-testid="energy-systems-copy"
      sx={{
        maxWidth: 250,
        mx: 'auto',
        mb: 5,
        fontSize: 11,
        lineHeight: '18px',
        letterSpacing: '0.8px',
        overflowWrap: 'anywhere',
      }}
    >
      <Box id={`${id}-help`} sx={{ mb: 2 }}>
        <Copy name="explanation" />
      </Box>
      <DropDownSelect
        id={`${id}-select`}
        ariaLabel={t('systems.copy.select')}
        ariaDescribedby={`${id}-help ${id}-optional ${id}-status`}
        value={selected}
        options={options}
        iconSx={{ color: selected ? '#075cff' : '#111' }}
        renderSelectedValue={(option) =>
          source ? title(source) : option?.label
        }
        placeholder={t('systems.copy.select')}
        disabled={!session.canCopy() || !options.length}
        onChange={(event) => {
          const item = items.find(
            (candidate) => candidate.saved_id === event.target.value
          )
          if (item) void session.choose(item)
          else cancel()
        }}
        renderOption={(option) => {
          const item = items.find(
            (candidate) => candidate.saved_id === option.value
          )!
          return (
            <Box sx={{ width: '100%', minWidth: 0 }}>
              <Box sx={{ fontWeight: 700 }}>{title(item)}</Box>
              {item.display_name && address(item) && <Box>{address(item)}</Box>}
              <Box>
                <Copy name="key" params={{ key: item.building_key }} />
              </Box>
              {item.base_status === 'unavailable' && (
                <Box>
                  <Copy name="historical" />
                </Box>
              )}
            </Box>
          )
        }}
        selectSx={{
          borderRadius: '10px',
          height: 'auto',
          minHeight: 32,
          '& .MuiSelect-select': {
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
            color: selected ? '#075cff' : undefined,
            py: 1,
          },
          '& .MuiOutlinedInput-notchedOutline': { borderRadius: '10px' },
        }}
        menuPaperSx={{
          borderRadius: '10px',
          maxWidth: 'calc(100vw - 32px)',
          '& [data-slot="list"]': { maxHeight: 'min(186px, 45vh)' },
        }}
        menuItemSx={{
          minHeight: 52,
          borderBottom: '1px solid #ddd',
          fontSize: 11,
          lineHeight: '16px',
          '&[data-highlighted], &:hover': { bgcolor: '#f4f4f4' },
        }}
      />
      <Box
        id={`${id}-optional`}
        sx={{ fontWeight: 700, textAlign: 'right', mt: 1 }}
      >
        <Copy name="optional" />
      </Box>
      <Box id={`${id}-status`} role="status" aria-live="polite" sx={{ mt: 1 }}>
        {list.isLoading && <Copy name="list_loading" />}
        {!list.configured && <Copy name="error.configuration" />}
        {error && <Copy name={`error.${errorKey(error)}`} />}
        {list.hasLoaded && !items.length && !error && !list.hasNextPage && (
          <Copy name="list_empty" />
        )}
        {list.hasLoaded && !items.length && list.hasNextPage && (
          <Copy name="more_candidates" />
        )}
        {busy && <Copy name="loading" />}
        {state.kind === 'empty' && <Copy name="no_answers" />}
        {state.kind === 'stale' && <Copy name="stale" />}
        {state.kind === 'error' && (
          <Copy name={`error.${errorKey(state.error)}`} />
        )}
        {state.kind === 'applied' && (
          <Box sx={{ fontWeight: 700, mt: 2 }}>
            <Copy name="applied" params={{ source: title(state.source) }} />
          </Box>
        )}
      </Box>
      <Box
        sx={{
          display: 'flex',
          gap: 1,
          flexWrap: 'wrap',
          mt: 1,
          '& button': {
            fontSize: 11,
            lineHeight: '16px',
            minHeight: 28,
            px: 1,
            py: 0,
          },
        }}
      >
        {list.configured && (
          <Button
            type="button"
            disabled={list.isFetching}
            onClick={() => {
              session.cancel()
              void list.refresh()
            }}
          >
            <Copy name="refresh" />
          </Button>
        )}
        {list.hasNextPage && error !== 'invalid-request' && (
          <Button
            type="button"
            disabled={list.isFetching}
            onClick={() => {
              void list.fetchNextPage()
            }}
          >
            <Copy name="load_more" />
          </Button>
        )}
        {/* Contract failures require a refreshed list and a new source choice. */}
        {state.kind === 'error' && state.error !== 'contract' && (
          <Button
            type="button"
            disabled={!session.canCopy()}
            onClick={() => {
              void session.choose(state.source)
            }}
          >
            <Copy name="retry" />
          </Button>
        )}
        {(busy || state.kind === 'applied' || state.kind === 'empty') && (
          <Button type="button" onClick={cancel}>
            <Copy name="cancel" />
          </Button>
        )}
      </Box>
      {state.kind === 'confirm' && (
        <Box
          role="alertdialog"
          aria-modal="false"
          aria-labelledby={`${id}-replace`}
          aria-describedby={`${id}-replace-help`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              cancel()
            }
          }}
          sx={{
            border: '1px solid #aaa',
            borderRadius: '10px',
            p: 2,
            mt: 2,
            bgcolor: '#fff',
          }}
        >
          <Box id={`${id}-replace`} sx={{ fontWeight: 700 }}>
            <Copy
              name="replace_title"
              params={{ source: title(state.source) }}
            />
          </Box>
          <Box id={`${id}-replace-help`} sx={{ my: 1 }}>
            <Copy name="replace_help" />
            <Box component="ul" sx={{ pl: 2, my: 1 }}>
              {Object.keys(state.set).map((path) => (
                <li key={path}>
                  <Copy name={`path.${path}`} />
                </li>
              ))}
            </Box>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <Button ref={keep} type="button" onClick={cancel}>
              <Copy name="keep" />
            </Button>
            <Button
              type="button"
              onClick={() => {
                session.replace()
                restoreFocus()
              }}
            >
              <Copy name="replace" />
            </Button>
          </Box>
        </Box>
      )}
    </Box>
  )
}
