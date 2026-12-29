import { expectedPosition } from '@music-in-sync/shared'
import { useEffect } from 'react'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'

export function SyncController() {
  const playback = useRoomStore((s) => s.room?.playback)
  const clockOffset = useRoomStore((s) => s.clockOffset)
  const unlocked = usePlayerStore((s) => s.unlocked)
  const sync = usePlayerStore((s) => s.sync)

  useEffect(() => {
    if (!playback) return
    // One anchor key per server playback action (play/pause/seek/next/...).
    // The 1s sync ticks and clock-offset updates reuse the same key, which
    // is how the player store tells a discrete user action from a tick.
    const anchorKey = [
      playback.songId ?? '',
      playback.anchorServerTime,
      playback.position,
      playback.isPlaying ? 1 : 0,
      playback.updatedBy ?? '',
    ].join('|')
    sync({
      songId: playback.songId,
      videoId: playback.videoId,
      isPlaying: playback.isPlaying,
      position: expectedPosition(playback, Date.now() + clockOffset),
      anchorKey,
    })
  }, [playback, clockOffset, unlocked, sync])

  useEffect(() => {
    const timer = setInterval(() => usePlayerStore.getState().updateTime(), 500)
    return () => clearInterval(timer)
  }, [])

  return null
}
