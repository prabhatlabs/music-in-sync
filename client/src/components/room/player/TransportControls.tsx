import { ListVideo, Pause, Play, Repeat, SkipBack, SkipForward } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useRoomStore } from '@/stores/roomStore'

export function TransportControls() {
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)
  const send = useRoomStore((s) => s.send)

  if (!room) return null

  const { playback } = room
  const canControl = room.controlMode === 'all' || room.hostId === clientId

  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label="Loop queue"
          aria-pressed={room.loopQueue}
          title={room.loopQueue ? 'Loop queue on' : 'Loop queue off'}
          disabled={room.playlist.length === 0 || !canControl}
          onClick={() => send({ type: 'playback:settings', loopQueue: !room.loopQueue })}
          className={room.loopQueue ? 'text-primary' : 'text-muted-foreground'}
        >
          <Repeat className="size-5" />
        </Button>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label="Previous"
          disabled={room.playlist.length === 0 || !canControl}
          onClick={() => send({ type: 'playback', action: 'prev' })}
        >
          <SkipBack className="size-5" />
        </Button>
        <Button
          size="icon-lg"
          className="size-14 rounded-full"
          disabled={room.playlist.length === 0 || !canControl}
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
          disabled={room.playlist.length === 0 || !canControl}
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
          disabled={room.playlist.length === 0 || !canControl}
          onClick={() => send({ type: 'playback:settings', autoplay: !room.autoplay })}
          className={room.autoplay ? 'text-primary' : 'text-muted-foreground'}
        >
          <ListVideo className="size-5" />
        </Button>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {canControl
          ? 'You can control playback and edit the queue.'
          : 'Only the host can control playback and edit the queue right now.'}
      </p>
    </>
  )
}