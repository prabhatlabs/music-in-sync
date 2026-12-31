import type { LyricsResult, SearchResult, VideoMetadata } from '@music-in-sync/shared'

export interface LyricsRequest {
  title: string
  artist: string
  duration: number
  videoId?: string
}

export class LyricsApiError extends Error {
  readonly status: number
  readonly retryAfterSeconds: number | undefined

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message)
    this.name = 'LyricsApiError'
    this.status = status
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export async function createRoom(): Promise<string> {
  const res = await fetch('/api/rooms', { method: 'POST' })
  if (!res.ok) throw new Error('Could not create a room.')
  const data = (await res.json()) as { code: string }
  return data.code
}

export async function searchSongs(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(body.error ?? 'Search failed.')
  }
  const data = (await res.json()) as { results: SearchResult[] }
  return data.results
}

export async function fetchSongMetadata(input: string): Promise<VideoMetadata> {
  const res = await fetch(`/api/metadata?url=${encodeURIComponent(input)}`)
  const data = (await res.json()) as VideoMetadata & { error?: string }
  if (!res.ok) throw new Error(data.error ?? 'Invalid YouTube link.')
  return data
}

export async function fetchLyrics(
  request: LyricsRequest,
  signal?: AbortSignal,
): Promise<LyricsResult> {
  const params = new URLSearchParams({
    title: request.title,
    artist: request.artist,
    duration: String(request.duration),
  })
  if (request.videoId) params.set('videoId', request.videoId)
  const res = await fetch(`/api/lyrics?${params.toString()}`, { signal })
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {
      error?: string
      retryAfterSeconds?: number
    }
    const retryFromHeader = Number(res.headers.get('retry-after'))
    const retryAfterSeconds =
      typeof data.retryAfterSeconds === 'number' && Number.isFinite(data.retryAfterSeconds)
        ? data.retryAfterSeconds
        : Number.isFinite(retryFromHeader) && retryFromHeader > 0
          ? retryFromHeader
          : undefined
    throw new LyricsApiError(
      data.error ?? 'Could not load lyrics right now.',
      res.status,
      retryAfterSeconds,
    )
  }
  return (await res.json()) as LyricsResult
}
