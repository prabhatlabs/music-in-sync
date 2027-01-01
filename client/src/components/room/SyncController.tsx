import { PLAYER, expectedPosition } from '@music-in-sync/shared'
import { useEffect, useRef } from 'react'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'

export function SyncController() {
  const playback = useRoomStore((s) => s.room?.playback)
  const clockOffset = useRoomStore((s) => s.clockOffset)
  const forceSyncNonce = useRoomStore((s) => s.forceSyncNonce)
  const manualForceSyncNonce = useRoomStore((s) => s.manualForceSyncNonce)
  const unlocked = usePlayerStore((s) => s.unlocked)
  const sync = usePlayerStore((s) => s.sync)
  const lastForcedNonceRef = useRef(0)
  const lastManualNonceRef = useRef(0)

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
    // A bumped nonce means the server unicast sync:correct at this tab
    // (it reported gross drift): force re-application of the anchor once.
    const force = forceSyncNonce !== lastForcedNonceRef.current
    if (force) lastForcedNonceRef.current = forceSyncNonce
    // A bumped manual nonce means the user clicked force sync in the header:
    // same forced re-application, plus permission to bypass the seek settle
    // window at a lower drift threshold (this tab only, never the room).
    const manual = manualForceSyncNonce !== lastManualNonceRef.current
    if (manual) lastManualNonceRef.current = manualForceSyncNonce
    sync({
      songId: playback.songId,
      videoId: playback.videoId,
      isPlaying: playback.isPlaying,
      position: expectedPosition(playback, Date.now() + clockOffset),
      anchorKey,
      anchorServerTime: playback.anchorServerTime,
      force: force || manual,
      manual,
    })
  }, [playback, clockOffset, forceSyncNonce, manualForceSyncNonce, unlocked, sync])

  useEffect(() => {
    const timer = setInterval(() => {
      const state = usePlayerStore.getState()
      state.updateTime()
      state.report()
    }, PLAYER.updateIntervalMs)
    return () => clearInterval(timer)
  }, [])

  return null
}
