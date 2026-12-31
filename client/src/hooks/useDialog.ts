import { useCallback } from 'react'
import { useDialogStore } from '@/stores/dialogStore'
import type { DialogPayloadMap, DialogType } from '@/components/dialogs/types'

export function useDialog() {
  const open = useDialogStore((s) => s.open)
  const close = useDialogStore((s) => s.close)
  const closeAll = useDialogStore((s) => s.closeAll)
  const stack = useDialogStore((s) => s.stack)

  const isOpen = useCallback(
    (type: DialogType) => stack.some((d) => d.type === type),
    [stack],
  )

  return { open, close, closeAll, isOpen }
}

export function useIsDialogOpen(type: DialogType): boolean {
  return useDialogStore((s) => s.stack.some((d) => d.type === type))
}

// Convenience alias retained for typed call sites.
export type OpenDialogFn = <T extends DialogType>(
  type: T,
  payload?: DialogPayloadMap[T],
) => string