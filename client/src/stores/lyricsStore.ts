import type { LyricsResult } from '@music-in-sync/shared'
import { create } from 'zustand'
import { fetchLyrics, LyricsApiError, type LyricsRequest } from '@/lib/api'

export type LyricsStatus = 'idle' | 'loading' | 'ready' | 'error'

interface LyricsStore {
  songId: string | null
  status: LyricsStatus
  result: LyricsResult | null
  error: string | null
  retryAfterSeconds: number | null
  requestKey: string | null
  load: (songId: string, request: LyricsRequest) => void
  retry: () => void
  reset: () => void
}

const initialState = {
  songId: null as string | null,
  status: 'idle' as LyricsStatus,
  result: null as LyricsResult | null,
  error: null as string | null,
  retryAfterSeconds: null as number | null,
  requestKey: null as string | null,
}

let controller: AbortController | null = null
let requestId = 0
let lastRequest: { songId: string; request: LyricsRequest } | null = null

function makeRequestKey(songId: string, request: LyricsRequest): string {
  return `${songId}\u0000${request.title}\u0000${request.artist}\u0000${request.duration}\u0000${request.videoId ?? ''}`
}

export const useLyricsStore = create<LyricsStore>((set, get) => {
  const startLoad = async (
    songId: string,
    request: LyricsRequest,
    force: boolean,
  ): Promise<void> => {
    const key = makeRequestKey(songId, request)
    const current = get()
    if (
      !force &&
      current.requestKey === key &&
      (current.status === 'loading' || current.status === 'ready')
    ) {
      lastRequest = { songId, request }
      return
    }

    controller?.abort()
    const nextController = new AbortController()
    controller = nextController
    const nextRequestId = ++requestId
    lastRequest = { songId, request }

    set({
      songId,
      status: 'loading',
      result: null,
      error: null,
      retryAfterSeconds: null,
      requestKey: key,
    })

    try {
      const result = await fetchLyrics(request, nextController.signal)
      if (nextRequestId !== requestId) return
      set({ status: 'ready', result, error: null, retryAfterSeconds: null })
    } catch (error) {
      if (nextController.signal.aborted || nextRequestId !== requestId) return
      const apiError = error instanceof LyricsApiError ? error : null
      set({
        status: 'error',
        result: null,
        error: error instanceof Error ? error.message : 'Could not load lyrics right now.',
        retryAfterSeconds: apiError?.retryAfterSeconds ?? null,
      })
    } finally {
      if (nextRequestId === requestId && controller === nextController) controller = null
    }
  }

  return {
    ...initialState,

    load: (songId, request) => {
      void startLoad(songId, request, false)
    },

    retry: () => {
      if (!lastRequest) return
      void startLoad(lastRequest.songId, lastRequest.request, true)
    },

    reset: () => {
      requestId++
      controller?.abort()
      controller = null
      lastRequest = null
      set({ ...initialState })
    },
  }
})
