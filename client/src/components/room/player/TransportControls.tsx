import { Button } from '@/components/ui/button'
import { useDialogStore } from '@/stores/dialogStore'
import { useRoomStore } from '@/stores/roomStore'
import { useUiStore } from '@/stores/uiStore'
import { ListMusic, Pause, Play, Repeat, SkipBack, SkipForward } from 'lucide-react'

export function TransportControls() {
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)
  const send = useRoomStore((s) => s.send)
  const open = useDialogStore((s) => s.open)
  const queuePanelOpen = useUiStore((s) => s.queuePanelOpen)
  const toggleQueuePanel = useUiStore((s) => s.toggleQueuePanel)

  if (!room) return null

  const { playback } = room
  const isHost = room.hostId === clientId
  const canControl = room.controlMode === 'all' || isHost

  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-2 md:gap-3">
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
          aria-label="Open queue"
          title="Open queue"
          className="lg:hidden"
          onClick={() => open('queue')}
        >
          <ListMusic className="size-5" />
        </Button>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label={queuePanelOpen ? 'Hide queue' : 'Show queue'}
          aria-pressed={queuePanelOpen}
          title={queuePanelOpen ? 'Hide queue' : 'Show queue'}
          className={`hidden lg:inline-flex ${queuePanelOpen ? 'text-primary' : 'text-muted-foreground'}`}
          onClick={toggleQueuePanel}
        >
          <ListMusic className="size-5" />
        </Button>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {
          isHost
          ? "You are host."
          : canControl
          ? 'You can control playback and edit the queue.'
              : 'Host only control.'
        }
      </p>
    </>
  )
}
