import { create } from 'zustand'

type UiState = {
  /** Whether the queue (PlaylistPanel) column is shown beside the player on
   *  large screens. Inert below `lg`, where the queue opens as a dialog. */
  queuePanelOpen: boolean
  toggleQueuePanel: () => void
}

export const useUiStore = create<UiState>((set) => ({
  queuePanelOpen: true,
  toggleQueuePanel: () => set((s) => ({ queuePanelOpen: !s.queuePanelOpen })),
}))
