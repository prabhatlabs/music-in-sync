import { PLAYER } from '@music-in-sync/shared'
import { useEffect } from 'react'
import { CoverImage } from '@/components/player/CoverImage'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'
import { Badge } from '@/components/ui/badge'
import { formatTime } from '@/lib/format'
import { Slider } from '@/components/ui/slider'
import { Music2 } from 'lucide-react'

export function TrackInfoSection() {
  const room = useRoomStore((s) => s.room)
  const rtt = useRoomStore((s) => s.rtt)

  useEffect(() => {
    const release = () => {
      setTimeout(() => {
        if (usePlayerStore.getState().isScrubbing) usePlayerStore.getState().cancelScrub()
      }, 0)
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [])

  const currentTime = usePlayerStore((s) => s.currentTime)
  const scrubTime = usePlayerStore((s) => s.scrubTime)
  const isScrubbing = usePlayerStore((s) => s.isScrubbing)
  const beginScrub = usePlayerStore((s) => s.beginScrub)
  const updateScrub = usePlayerStore((s) => s.updateScrub)
  const commitScrub = usePlayerStore((s) => s.commitScrub)
  const duration = usePlayerStore((s) => s.duration)
  const drift = usePlayerStore((s) => s.drift)

  if (!room) return null

  const { playback } = room
  const currentSong = room.playlist.find((s) => s.id === playback.songId) ?? null
  const inSync = drift < PLAYER.displayDriftThresholdS
  const displayTime = isScrubbing ? scrubTime : currentTime

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {currentSong && currentSong.thumbnail.length > 0 ? (
            <CoverImage
              thumbnails={currentSong.thumbnail}
              size="sm"
              alt=""
              className="size-10 shrink-0 rounded object-cover"
            />
          ) : (
            <div className="flex size-10 shrink-0 items-center justify-center rounded bg-muted">
              <Music2 className="size-4 text-muted-foreground" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="truncate font-heading text-lg font-semibold">
              {currentSong?.title ?? 'Nothing playing'}
            </h2>
            <p className="truncate text-sm text-muted-foreground">
              {currentSong
                ? `${currentSong.artist}${currentSong.addedBy ? ` · added by ${currentSong.addedBy}` : ''}`
                : 'Search or paste a link to queue the first track.'}
            </p>
          </div>
        </div>
        <Badge variant={inSync ? 'success' : 'secondary'} className="shrink-0">
          {inSync ? 'In sync' : `Correcting ${drift.toFixed(1)}s`}
          {rtt > 0 ? ` · ${rtt}ms` : ''}
        </Badge>
      </div>

      <Slider
        value={[duration > 0 ? Math.min(displayTime, duration) : 0]}
        max={duration || 1}
        step={1}
        disabled={!playback.videoId || duration <= 0}
        onPointerDown={() => beginScrub()}
        onKeyDown={() => beginScrub()}
        onValueChange={(value) => {
          const next = Array.isArray(value) ? (value[0] ?? 0) : value
          updateScrub(next)
        }}
        onValueCommitted={(value) => {
          const seconds = Array.isArray(value) ? (value[0] ?? 0) : value
          commitScrub(seconds)
        }}
      />
      <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
        <span>{formatTime(displayTime)}</span>
        <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
      </div>
    </div>
  )
}
