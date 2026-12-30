import type { SearchResult, VideoMetadata } from '@music-in-sync/shared'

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
