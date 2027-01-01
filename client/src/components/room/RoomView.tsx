import { PlaylistPanel } from '@/components/room/PlaylistPanel'
import { Button } from '@/components/ui/button'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'
import { useDialogStore } from '@/stores/dialogStore'
import { useUiStore } from '@/stores/uiStore'
import { Loader2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import PlayerCard from './PlayerCard'
import LyricsCard from './LyricsCard'
import { useEffect, useState } from 'react'

const MODE_TRANSITION_MS = 520

export function RoomView() {
  const room = useRoomStore((s) => s.room)
  const roomCode = useRoomStore((s) => s.roomCode)
  const status = useRoomStore((s) => s.status)
  const terminalError = useRoomStore((s) => s.terminalError)
  const closeRoom = useRoomStore((s) => s.closeRoom)
  const audioOnly = usePlayerStore((s) => s.audioOnly)
  const reduceMotion = usePrefersReducedMotion()

  const closeAll = useDialogStore((s) => s.closeAll)
  const queuePanelOpen = useUiStore((s) => s.queuePanelOpen)
  const navigate = useNavigate()
  const [lyricsCardMounted, setLyricsCardMounted] = useState(!audioOnly)
  const [lyricsCardOpen, setLyricsCardOpen] = useState(!audioOnly)

  useEffect(() => {
    if (terminalError ||!room || !roomCode)
    closeAll()
  }, [terminalError, room, roomCode])

  useEffect(() => {
    if (!audioOnly) {
      setLyricsCardMounted(true)
      if (reduceMotion) {
        setLyricsCardOpen(true)
        return
      }
      const frame = requestAnimationFrame(() => setLyricsCardOpen(true))
      return () => cancelAnimationFrame(frame)
    }

    setLyricsCardOpen(false)
    if (reduceMotion) {
      setLyricsCardMounted(false)
      return
    }
    const timer = window.setTimeout(() => setLyricsCardMounted(false), MODE_TRANSITION_MS)
    return () => window.clearTimeout(timer)
  }, [audioOnly, reduceMotion])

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
        <div className="flex flex-col">
          <PlayerCard />
          {lyricsCardMounted && (
            <div
              className="lyrics-card-slot mt-3 md:mt-4"
              data-open={lyricsCardOpen ? 'true' : 'false'}
            >
              <div className="min-h-0 overflow-hidden">
                <LyricsCard />
              </div>
            </div>
          )}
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
