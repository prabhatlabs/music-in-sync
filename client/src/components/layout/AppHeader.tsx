import { PLAYER, isEmbedBlockedError, isValidRoomCode, normalizeRoomCode } from '@music-in-sync/shared'
import { Check, Headphones, Link2, LogOut, Music2, Radio, RefreshCw, Video } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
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
  const closeRoom = useRoomStore((s) => s.closeRoom)
  const status = useRoomStore((s) => s.status)
  const clientId = useRoomStore((s) => s.clientId)

  const audioOnly = usePlayerStore((s) => s.audioOnly)
  const toggleAudioOnly = usePlayerStore((s) => s.toggleAudioOnly)
  const drift = usePlayerStore((s) => s.drift)
  const unlocked = usePlayerStore((s) => s.unlocked)
  const isScrubbing = usePlayerStore((s) => s.isScrubbing)
  const embedError = usePlayerStore((s) => s.embedError)
  const forceSync = usePlayerStore((s) => s.forceSync)

  const { open } = useDialog()

  const isHost = room?.hostId === clientId

  const [copied, setCopied] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (syncTimer.current) clearTimeout(syncTimer.current)
  }, [])

  const isHomeRoute = location.pathname === '/'
  const showRoomActions = isRoomRoute && !!room && !!roomCode

  // Manual force-sync is local to this tab; disable it where a snap cannot
  // land (no track, tap-to-enable pending, disconnected, scrubbing, or an
  // embed that can never play/seek). The player store re-checks all of this.
  const forceSyncDisabled =
    !room?.playback.songId ||
    !unlocked ||
    status !== 'connected' ||
    isScrubbing ||
    isEmbedBlockedError(embedError) ||
    syncing
  const outOfSync = drift >= PLAYER.displayDriftThresholdS

  function handleForceSync() {
    if (forceSyncDisabled) return
    if (drift < PLAYER.manualForceThresholdS) {
      toast.info('Already in sync')
      return
    }
    if (!forceSync()) {
      toast.info('Force sync already in progress')
      return
    }
    setSyncing(true)
    if (syncTimer.current) clearTimeout(syncTimer.current)
    syncTimer.current = setTimeout(() => setSyncing(false), 600)
    toast.success('Syncing with room…')
  }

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
    <header className="sticky top-0 z-100 border-b border-foreground/10 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-3 py-2.5 md:px-5">
        <div className="flex items-center gap-3">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Music2 className="size-5" />
            </div>
            <div>
              <h1 className="font-heading text-lg font-bold leading-tight tracking-tight">Music in Sync</h1>
              <p className="text-xs text-muted-foreground">Listen together, in real time</p>
            </div>
          </Link>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5 md:gap-2">
          {isHomeRoute && (
            <>
              <a
                href="#how"
                className="rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                How it works
              </a>
              <a
                href="#features"
                className="rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                Features
              </a>
              <a
                href="#start"
                className="rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                Start
              </a>
            </>
          )}

          {showRoomActions && (
            <>
              <Button
                type="button"
                variant='success'
                size='sm'
                onClick={() => isHost ? open('members') : ""}
                aria-label="Show room members"
              >
                <Radio />
                {room!.members.length || '-'}/{room.maxMembers || "-"}
              </Button>

              <Button variant="outline" size='sm' onClick={() => void copyInvite()}>
                {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
                <span className="font-mono tracking-widest">{roomCode}</span>
              </Button>

              <Button
                variant="outline"
                size="icon-sm"
                onClick={handleForceSync}
                disabled={forceSyncDisabled}
                aria-label="Force sync with room"
                title="Force sync with room"
                className={
                  outOfSync ? 'border-amber-500/60 text-amber-600 dark:text-amber-400' : undefined
                }
              >
                <RefreshCw className={syncing ? 'size-4 animate-spin' : 'size-4'} />
              </Button>

              <Button
                variant="outline"
                size="icon-sm"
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
            <Button variant="destructive" size="icon-sm" onClick={leaveRoom} aria-label="Leave room">
              <LogOut />
            </Button>
          )}
        </nav>
      </div>
    </header>
  )
}
