import { PlaylistPanel } from '@/components/room/PlaylistPanel'
import { Button } from '@/components/ui/button'
import { useRoomStore } from '@/stores/roomStore'
import { useDialogStore } from '@/stores/dialogStore'
import { useUiStore } from '@/stores/uiStore'
import { Loader2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import PlayerCard from './PlayerCard'
import LyricsCard from './LyricsCard'
import { useEffect } from 'react'

export function RoomView() {
  const room = useRoomStore((s) => s.room)
  const roomCode = useRoomStore((s) => s.roomCode)
  const status = useRoomStore((s) => s.status)
  const terminalError = useRoomStore((s) => s.terminalError)
  const closeRoom = useRoomStore((s) => s.closeRoom)

  const closeAll = useDialogStore((s) => s.closeAll)
  const queuePanelOpen = useUiStore((s) => s.queuePanelOpen)
  const navigate = useNavigate()

  useEffect(() => {
    if (terminalError ||!room || !roomCode)
    closeAll()
  }, [terminalError, room, roomCode])

  if (terminalError) {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-4 text-center">
        <p className="text-lg font-medium">{terminalError}</p>
        <Button variant="ghost" onClick={() => { closeRoom(); navigate('/') }}>
          Back to home
        </Button>
      </main>
    )
  }

  if (!room || !roomCode) {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-4 text-center">
        <Loader2 className="size-8 animate-spin text-primary" />
        <p className="text-muted-foreground">
          {status === 'disconnected' ? 'Reconnecting to room…' : 'Joining room…'}
        </p>
        <Button variant="ghost" onClick={() => { closeRoom(); navigate('/') }}>
          Back to home
        </Button>
      </main>
    )
  }

  return (
    <div className="flex-1 overflow-x-clip">
      <main
        className={`mx-auto grid max-w-7xl grid-cols-1 gap-4 p-3 md:p-4 ${
          queuePanelOpen ? 'lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]' : ''
        }`}
      >
        <div className="space-y-3 md:space-y-4">
          <PlayerCard />
          <LyricsCard />
        </div>

        {queuePanelOpen && (
          <div className="hidden lg:block">
            <PlaylistPanel />
          </div>
        )}
      </main>
    </div>
  )
}
