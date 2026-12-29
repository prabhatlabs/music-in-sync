import { expectedPosition } from '@music-in-sync/shared'
import { useEffect, useRef } from 'react'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'

export function SyncController() {
  const playback = useRoomStore((s) => s.room?.playback)
  const clockOffset = useRoomStore((s) => s.clockOffset)
  const unlocked = usePlayerStore((s) => s.unlocked)
  const sync = usePlayerStore((s) => s.sync)

  const lastAnchorRef = useRef<number | null>(null)
  const lastUpdatedByRef = useRef<string | null>(null)

  useEffect(() => {
    if (!playback) return
    const aggressive =
      lastAnchorRef.current !== playback.anchorServerTime ||
      lastUpdatedByRef.current !== playback.updatedBy
    lastAnchorRef.current = playback.anchorServerTime
    lastUpdatedByRef.current = playback.updatedBy ?? null
    sync({
      songId: playback.songId,
      videoId: playback.videoId,
      isPlaying: playback.isPlaying,
      position: expectedPosition(playback, Date.now() + clockOffset),
      aggressive,
    })
  }, [playback, clockOffset, unlocked, sync])

  useEffect(() => {
    const timer = setInterval(() => usePlayerStore.getState().updateTime(), 500)
    return () => clearInterval(timer)
  }, [])

  return null
}
