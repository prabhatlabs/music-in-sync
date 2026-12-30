import type { SearchResult, VideoMetadata } from '@music-in-sync/shared'
import { toast } from 'sonner'
import { create } from 'zustand'
import { fetchSongMetadata, searchSongs } from '@/lib/api'

interface SearchStore {
  query: string
  results: SearchResult[]
  searching: boolean
  searched: boolean
  url: string
  loadingUrl: boolean
  setQuery: (query: string) => void
  setUrl: (url: string) => void
  search: (term: string) => Promise<void>
  resolveLink: (input: string) => Promise<VideoMetadata | null>
  cancelSearch: () => void
  clearResults: () => void
  reset: () => void
}

const initialState = {
  query: '',
  results: [] as SearchResult[],
  searching: false,
  searched: false,
  url: '',
  loadingUrl: false,
}

let controller: AbortController | null = null
let requestId = 0

export const useSearchStore = create<SearchStore>((set) => ({
  ...initialState,

  setQuery: (query) => set({ query }),

  setUrl: (url) => set({ url }),

  search: async (term) => {
    controller?.abort()
    const nextController = new AbortController()
    controller = nextController
    const nextRequestId = ++requestId
    set({ searching: true })
    try {
      const found = await searchSongs(term, nextController.signal)
      if (nextRequestId !== requestId) return
      set({ results: found, searched: true })
    } catch (error) {
      if (nextController.signal.aborted || nextRequestId !== requestId) return
      toast.error(error instanceof Error ? error.message : 'Search failed.')
    } finally {
      if (nextRequestId === requestId) {
        set({ searching: false })
        if (controller === nextController) controller = null
      }
    }
  },

  resolveLink: async (input) => {
    set({ loadingUrl: true })
    try {
      return await fetchSongMetadata(input)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Invalid link.')
      return null
    } finally {
      set({ loadingUrl: false })
    }
  },

  cancelSearch: () => {
    requestId++
    controller?.abort()
    controller = null
    set({ searching: false })
  },

  clearResults: () => set({ results: [], searched: false }),

  reset: () => {
    requestId++
    controller?.abort()
    controller = null
    set({ ...initialState, results: [] })
  },
}))
