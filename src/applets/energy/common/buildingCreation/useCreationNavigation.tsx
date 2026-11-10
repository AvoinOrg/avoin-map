import { useEffect, useRef, useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { Dialog } from '@base-ui/react/dialog'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import { useCreationDraft } from './CreationProvider'
import { draftNeedsGuard } from './controller'

export const useCreationNavigation = (
  key: string | null,
  onDeparture?: () => void
) => {
  const { controller, draft } = useCreationDraft(key)
  const guarded = !!draft && draftNeedsGuard(draft)
  const unresolved =
    !!draft &&
    ['pending', 'outcome-unknown', 'conflict'].includes(draft.mutation)
  const [open, setOpen] = useState(false)
  const current = useRef({ controller, key })
  current.current = { controller, key }
  const pending = useRef<{
    resolve: (leave: boolean) => void
    applicable: () => boolean
    controller: typeof controller
    key: typeof key
  } | null>(null)
  const decide = async (applicable: () => boolean = () => true) => {
    pending.current?.resolve(false)
    pending.current = null
    setOpen(false)
    if (!applicable()) return false
    try {
      controller?.scope.lease().assertCurrent()
    } catch {
      return false
    }
    const entry = key ? controller?.get(key) : null
    if (!entry || !draftNeedsGuard(entry)) return true
    return new Promise<boolean>((resolve) => {
      pending.current = { resolve, applicable, controller, key }
      setOpen(true)
    })
  }
  const close = (leave: boolean) => {
    const decision = pending.current
    pending.current = null
    setOpen(false)
    if (!decision) return
    let accepted =
      leave &&
      decision.applicable() &&
      decision.controller === current.current.controller &&
      decision.key === current.current.key
    try {
      decision.controller?.scope.lease().assertCurrent()
      const entry = decision.key ? decision.controller?.get(decision.key) : null
      // Re-read at decision time: a write may have started while the dialog was open.
      if (
        accepted &&
        entry &&
        !['pending', 'outcome-unknown', 'conflict'].includes(entry.mutation)
      )
        decision.controller?.discardDraftEdits(decision.key!)
    } catch {
      accepted = false
    }
    decision.resolve(accepted)
  }
  useBlocker({
    shouldBlockFn: async () => {
      onDeparture?.()
      return !(await decide())
    },
    enableBeforeUnload: () => {
      try {
        controller?.scope.lease().assertCurrent()
      } catch {
        return false
      }
      return guarded
    },
  })
  useEffect(() => {
    pending.current?.resolve(false)
    pending.current = null
    setOpen(false)
  }, [controller, key])
  useEffect(
    () => () => {
      pending.current?.resolve(false)
      pending.current = null
    },
    []
  )
  const copy = (name: string) => (
    <TText ns="energiakartta" keyName={`creation.${name}`} />
  )
  const dialog = (
    <Dialog.Root
      open={open && !!controller}
      onOpenChange={(next) => {
        if (!next) close(false)
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          render={(props) => (
            <Box
              {...props}
              sx={{
                position: 'fixed',
                inset: 0,
                bgcolor: '#0008',
                zIndex: 2000,
              }}
            />
          )}
        />
        <Dialog.Popup
          render={(props) => (
            <Box
              {...props}
              sx={{
                position: 'fixed',
                zIndex: 2001,
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                bgcolor: '#fff',
                borderRadius: '20px',
                p: 3,
                width: 'min(28rem, calc(100vw - 2rem))',
                boxSizing: 'border-box',
              }}
            />
          )}
        >
          <Dialog.Title>{copy('leave_title')}</Dialog.Title>
          <Dialog.Description>
            {copy(unresolved ? 'leave_unresolved' : 'leave_dirty')}
          </Dialog.Description>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <Button onClick={() => close(false)}>{copy('stay')}</Button>
            <Button onClick={() => close(true)}>
              {copy(unresolved ? 'leave_keep' : 'discard_leave')}
            </Button>
          </Box>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
  return {
    run: async (intent: () => void, applicable: () => boolean = () => true) => {
      if (!(await decide(applicable)) || !applicable()) return false
      intent()
      return true
    },
    cancel: () => close(false),
    dialog,
  }
}
