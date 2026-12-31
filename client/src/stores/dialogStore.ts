import { create } from 'zustand'
import type { DialogPayloadMap, DialogType, OpenDialog } from '@/components/dialogs/types'

type DialogState = {
  stack: OpenDialog[]
  open: <T extends DialogType>(type: T, payload?: DialogPayloadMap[T]) => string
  close: (id: string) => void
  closeAll: () => void
  isOpen: (type: DialogType) => boolean
}

export const useDialogStore = create<DialogState>((set, get) => ({
  stack: [],
  open: (type, payload) => {
    const id = crypto.randomUUID()
    set((s) => ({ stack: [...s.stack, { id, type, payload } as OpenDialog] }))
    return id
  },
  close: (id) => set((s) => ({ stack: s.stack.filter((d) => d.id !== id) })),
  closeAll: () => set({ stack: [] }),
  isOpen: (type) => get().stack.some((d) => d.type === type),
}))