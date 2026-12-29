import type { SearchResult } from '@music-in-sync/shared'

export interface VideoMetadata {
  videoId: string
  title: string
  artist: string
  thumbnail: string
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

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  return `${minutes}:${String(secs).padStart(2, '0')}`
}
