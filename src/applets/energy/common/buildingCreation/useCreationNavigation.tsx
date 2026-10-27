import { useEffect, useRef, useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { Dialog } from '@base-ui/react/dialog'
import { Box } from '#/common/style/theme'
import { Button } from '#/components/common/Button'
import TText from '#/components/common/TText'
import { useCreationDraft } from './CreationProvider'
import { draftNeedsGuard } from './controller'

export const useCreationNavigation = (key: string | null) => {
  const { controller, draft } = useCreationDraft(key)
  const guarded = !!draft && draftNeedsGuard(draft)
  const unresolved =
    !!draft &&
    ['pending', 'outcome-unknown', 'conflict'].includes(draft.mutation)
  const [open, setOpen] = useState(false)
  const pending = useRef<{
    promise: Promise<boolean>
    resolve: (leave: boolean) => void
  } | null>(null)
  const decide = async () => {
    try {
      controller?.scope.lease().assertCurrent()
    } catch {
      return true
    }
    if (!guarded) return true
    if (pending.current) return pending.current.promise
    let resolve!: (leave: boolean) => void
    const promise = new Promise<boolean>((done) => {
      resolve = done
    })
    pending.current = { promise, resolve }
    setOpen(true)
    return promise
  }
  const close = (leave: boolean) => {
    if (leave && !unresolved && key) controller?.discardDraftEdits(key)
    pending.current?.resolve(leave)
    pending.current = null
    setOpen(false)
  }
  useBlocker({
    shouldBlockFn: async () => !(await decide()),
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
    if (!controller) {
      pending.current?.resolve(true)
      pending.current = null
      setOpen(false)
    }
  }, [controller])
  useEffect(
    () => () => {
      pending.current?.resolve(true)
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
    run: async (intent: () => void) => {
      if (await decide()) intent()
    },
    dialog,
  }
}
