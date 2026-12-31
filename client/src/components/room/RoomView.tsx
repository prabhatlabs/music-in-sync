import { AddSongDialog } from '@/components/room/AddSongDialog'
import { PlaylistPanel } from '@/components/room/PlaylistPanel'
import { Button } from '@/components/ui/button'
import { useRoomStore } from '@/stores/roomStore'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import ControlsCard from './ControlsCard'
import LyricsCard from './LyricsCard'
import MembersCard from './MembersCard'
import VideoCard from './VideoCard'

export function RoomView() {
  const room = useRoomStore((s) => s.room)
  const roomCode = useRoomStore((s) => s.roomCode)
  const status = useRoomStore((s) => s.status)
  const closeRoom = useRoomStore((s) => s.closeRoom)

  const [addOpen, setAddOpen] = useState(false)
  const navigate = useNavigate()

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
    <div className="flex-1">
      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <VideoCard onAddClick={() => setAddOpen(true)} />
          <ControlsCard />
          <LyricsCard />
          <MembersCard />
        </div>

        <PlaylistPanel onAddClick={() => setAddOpen(true)} />
      </main>

      <AddSongDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  )
}
