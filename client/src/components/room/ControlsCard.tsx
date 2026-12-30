import { ListVideo, Pause, Play, Repeat, SkipBack, SkipForward } from 'lucide-react'
import { useEffect } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Slider } from '@/components/ui/slider'
import { formatTime } from '@/lib/format'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'

export default function ControlsCard() {
  const room = useRoomStore((s) => s.room)
  const rtt = useRoomStore((s) => s.rtt)
  const send = useRoomStore((s) => s.send)

  const currentTime = usePlayerStore((s) => s.currentTime)
  const scrubTime = usePlayerStore((s) => s.scrubTime)
  const isScrubbing = usePlayerStore((s) => s.isScrubbing)
  const beginScrub = usePlayerStore((s) => s.beginScrub)
  const updateScrub = usePlayerStore((s) => s.updateScrub)
  const commitScrub = usePlayerStore((s) => s.commitScrub)
  const duration = usePlayerStore((s) => s.duration)
  const drift = usePlayerStore((s) => s.drift)

  useEffect(() => {
    // Fallback cleanup if a pointer drag ends without a slider commit.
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

  if (!room) return null

  const { playback } = room
  const currentSong = room.playlist.find((s) => s.id === playback.songId) ?? null
  const videoId = playback.videoId
  const inSync = drift < 0.8
  const displayTime = isScrubbing ? scrubTime : currentTime

  return (
    <Card className="p-4 gap-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate font-heading text-xl font-semibold">
            {currentSong?.title ?? 'Nothing playing'}
          </h2>
          <p className="truncate text-sm text-muted-foreground">
            {currentSong
              ? `${currentSong.artist}${currentSong.addedBy ? ` · added by ${currentSong.addedBy}` : ''}`
              : 'Search or paste a link to queue the first track.'}
          </p>
        </div>
        <Badge variant={inSync ? 'secondary' : 'outline'} className="shrink-0">
          {inSync ? 'In sync' : `Correcting ${drift.toFixed(1)}s`}
          {rtt > 0 ? ` · ${rtt}ms` : ''}
        </Badge>
      </div>

      <div className="space-y-1.5 mt-2">
        <Slider
          value={[duration > 0 ? Math.min(displayTime, duration) : 0]}
          max={duration || 1}
          step={1}
          disabled={!videoId || duration <= 0}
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

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label="Loop queue"
          aria-pressed={room.loopQueue}
          title={room.loopQueue ? 'Loop queue on' : 'Loop queue off'}
          disabled={room.playlist.length === 0}
          onClick={() => send({ type: 'playback:settings', loopQueue: !room.loopQueue })}
          className={room.loopQueue ? 'text-primary' : 'text-muted-foreground'}
        >
          <Repeat className="size-5" />
        </Button>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label="Previous"
          disabled={room.playlist.length === 0}
          onClick={() => send({ type: 'playback', action: 'prev' })}
        >
          <SkipBack className="size-5" />
        </Button>
        <Button
          size="icon-lg"
          className="size-14 rounded-full"
          disabled={room.playlist.length === 0}
          onClick={() =>
            send({ type: 'playback', action: playback.isPlaying ? 'pause' : 'play' })
          }
        >
          {playback.isPlaying ? <Pause className="size-5" /> : <Play className="size-5" />}
        </Button>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label="Next"
          disabled={room.playlist.length === 0}
          onClick={() => send({ type: 'playback', action: 'next' })}
        >
          <SkipForward className="size-5" />
        </Button>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label="Autoplay next"
          aria-pressed={room.autoplay}
          title={room.autoplay ? 'Autoplay next on' : 'Autoplay next off'}
          disabled={room.playlist.length === 0}
          onClick={() => send({ type: 'playback:settings', autoplay: !room.autoplay })}
          className={room.autoplay ? 'text-primary' : 'text-muted-foreground'}
        >
          <ListVideo className="size-5" />
        </Button>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        Anyone in this room can control playback and edit the queue.
      </p>
    </Card>
  )
}
