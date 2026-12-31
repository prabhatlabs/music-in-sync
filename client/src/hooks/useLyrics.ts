import type { Song } from '@music-in-sync/shared'
import { useEffect } from 'react'
import { parseFormattedDuration } from '@/lib/format'
import { useLyricsStore } from '@/stores/lyricsStore'

/** Prefer the queue's listed duration, falling back to the player's when
 *  pasted links have no duration metadata. */
export function resolveTrackDuration(song: Song, playerDuration: number): number | null {
  const fromQueue = parseFormattedDuration(song.duration)
  if (fromQueue !== null) return fromQueue
  if (Number.isFinite(playerDuration) && playerDuration >= 1) {
    return Math.round(playerDuration)
  }
  return null
}

export function useLyrics(song: Song | null, playerDuration: number) {
  const currentSongId = useLyricsStore((s) => s.songId)
  const status = useLyricsStore((s) => s.status)
  const result = useLyricsStore((s) => s.result)
  const error = useLyricsStore((s) => s.error)
  const retryAfterSeconds = useLyricsStore((s) => s.retryAfterSeconds)
  const load = useLyricsStore((s) => s.load)
  const retry = useLyricsStore((s) => s.retry)
  const reset = useLyricsStore((s) => s.reset)

  const songId = song?.id ?? null
  const title = song?.title ?? ''
  const artist = song?.artist ?? ''
  const videoId = song?.videoId ?? ''
  const duration = song ? resolveTrackDuration(song, playerDuration) : null

  useEffect(() => {
    if (!songId || !title || !artist || duration === null) {
      reset()
      return
    }
    load(songId, {
      title,
      artist,
      duration,
      ...(videoId ? { videoId } : {}),
    })
  }, [songId, title, artist, videoId, duration, load, reset])

  const isCurrent = songId !== null && currentSongId === songId
  return {
    status: isCurrent ? status : songId && duration !== null ? 'loading' : 'idle',
    result: isCurrent ? result : null,
    error: isCurrent ? error : null,
    retryAfterSeconds: isCurrent ? retryAfterSeconds : null,
    retry,
  }
}
