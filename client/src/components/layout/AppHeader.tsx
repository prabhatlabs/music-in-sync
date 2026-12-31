import { isValidRoomCode, normalizeRoomCode } from '@music-in-sync/shared'
import { Check, Headphones, Link2, LogOut, Music2, Radio, Video } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ModeToggle } from '@/components/layout/mode-toggle'
import { useDialog } from '@/hooks/useDialog'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'

export function AppHeader() {
  const location = useLocation()
  const navigate = useNavigate()
  const roomCodeSegment = /^\/room\/([^/]+)\/?$/.exec(location.pathname)?.[1]
  const isRoomRoute = !!roomCodeSegment && isValidRoomCode(normalizeRoomCode(roomCodeSegment))

  const room = useRoomStore((s) => s.room)
  const roomCode = useRoomStore((s) => s.roomCode)
  const status = useRoomStore((s) => s.status)
  const closeRoom = useRoomStore((s) => s.closeRoom)

  const audioOnly = usePlayerStore((s) => s.audioOnly)
  const toggleAudioOnly = usePlayerStore((s) => s.toggleAudioOnly)

  const { open } = useDialog()

  const [copied, setCopied] = useState(false)

  const showRoomActions = isRoomRoute && !!room && !!roomCode

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      toast.success('Invite link copied')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Could not copy the link')
    }
  }

  function leaveRoom() {
    closeRoom()
    navigate('/')
  }

  return (
    <header className="sticky top-0 z-40 border-b bg-card/50 backdrop-blur supports-[backdrop-filter]:bg-card/40">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Music2 className="size-5" />
            </div>
            <div>
              <h1 className="font-heading text-lg font-bold leading-tight">Music in Sync</h1>
              <p className="text-xs text-muted-foreground">Listen together, in real time</p>
            </div>
          </Link>
        </div>

        <nav className="flex flex-wrap items-center gap-2">
          {showRoomActions && (
            <>
              <button
                type="button"
                onClick={() => open('members')}
                aria-label="Show room members"
                className="inline-flex"
              >
                <Badge variant={status === 'connected' ? 'success' : 'destructive'} className="gap-1.5 cursor-pointer">
                  <Radio className="size-3" />
                  {room!.members.length || '-'}
                </Badge>
              </button>

              <Button variant="outline" size="default" onClick={() => void copyInvite()}>
                {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
                <span className="font-mono tracking-widest">{roomCode}</span>
              </Button>

              <Button
                variant="outline"
                size="icon"
                onClick={toggleAudioOnly}
                aria-pressed={audioOnly}
                aria-label={audioOnly ? 'Switch to video mode' : 'Switch to audio only mode'}
              >
                {audioOnly ? <Headphones className="size-4" /> : <Video className="size-4" />}
              </Button>
            </>
          )}

          <ModeToggle />

          {showRoomActions && (
            <Button variant="destructive" size="icon" onClick={leaveRoom} aria-label="Leave room">
              <LogOut />
            </Button>
          )}
        </nav>
      </div>
    </header>
  )
}
