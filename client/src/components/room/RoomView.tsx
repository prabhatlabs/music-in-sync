import { LandingEyebrow } from '@/components/home/LandingEyebrow'
import { MembersPanel } from '@/components/room/MembersPanel'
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
import { SyncBadge } from './player/SyncBadge'

function RoomStatusCard({
  title,
  body,
  loading = false,
  onBack,
}: {
  title: string
  body: string
  loading?: boolean
  onBack: () => void
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-[1.25rem] bg-card p-6 text-center shadow-[0_18px_40px_color-mix(in_oklch,var(--foreground)_6%,transparent)] ring-1 ring-foreground/10">
        {loading && <Loader2 className="mx-auto mb-4 size-8 animate-spin text-primary" />}
        <LandingEyebrow className="justify-center">Room</LandingEyebrow>
        <h1 className="mt-3 font-heading text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{body}</p>
        <Button className="mt-5" variant="ghost" onClick={onBack}>
          Back to home
        </Button>
      </div>
    </main>
  )
}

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

  function goHome() {
    closeRoom()
    navigate('/')
  }

  if (terminalError) {
    return (
      <RoomStatusCard
        title="Could not stay in the room"
        body={terminalError}
        onBack={goHome}
      />
    )
  }

  if (!room || !roomCode) {
    return (
      <RoomStatusCard
        title={status === 'disconnected' ? 'Reconnecting' : 'Joining room'}
        body={status === 'disconnected' ? 'Reconnecting to room…' : 'Joining room…'}
        loading
        onBack={goHome}
      />
    )
  }

  return (
    <div className="flex-1 overflow-clip">
      <main
        className={`mx-auto grid max-w-7xl grid-cols-1 gap-4 p-3 pb-10 md:gap-5 md:p-5 md:pb-12 ${
          queuePanelOpen ? 'lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]' : ''
        }`}
      >
        <div className="flex flex-col relative">
          <SyncBadge className="absolute top-2 left-2 z-50" />
          <PlayerCard />
          <div className="mt-4">
            <LyricsCard />
          </div>
        </div>

        {queuePanelOpen && (
          <div className="hidden lg:flex lg:flex-col lg:gap-4 z-50">
            <PlaylistPanel />
            <MembersPanel />
          </div>
        )}
      </main>
    </div>
  )
}
