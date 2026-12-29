import {
  Check,
  Crown,
  ExternalLink,
  Headphones,
  Link2,
  Loader2,
  LogOut,
  Music2,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Video,
  Volume2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { AddSongDialog } from '@/components/AddSongDialog'
import { ModeToggle } from '@/components/mode-toggle'
import { PlaylistPanel } from '@/components/PlaylistPanel'
import { VideoPlayer } from '@/components/VideoPlayer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Slider } from '@/components/ui/slider'
import { formatTime } from '@/lib/api'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'

export function RoomView() {
  const room = useRoomStore((s) => s.room)
  const roomCode = useRoomStore((s) => s.roomCode)
  const status = useRoomStore((s) => s.status)
  const rtt = useRoomStore((s) => s.rtt)
  const send = useRoomStore((s) => s.send)
  const closeRoom = useRoomStore((s) => s.closeRoom)
  const clientId = useRoomStore((s) => s.clientId)

  const unlocked = usePlayerStore((s) => s.unlocked)
  const unlock = usePlayerStore((s) => s.unlock)
  const currentTime = usePlayerStore((s) => s.currentTime)
  const scrubTime = usePlayerStore((s) => s.scrubTime)
  const isScrubbing = usePlayerStore((s) => s.isScrubbing)
  const beginScrub = usePlayerStore((s) => s.beginScrub)
  const updateScrub = usePlayerStore((s) => s.updateScrub)
  const commitScrub = usePlayerStore((s) => s.commitScrub)
  const duration = usePlayerStore((s) => s.duration)
  const drift = usePlayerStore((s) => s.drift)
  const embedError = usePlayerStore((s) => s.embedError)
  const audioOnly = usePlayerStore((s) => s.audioOnly)
  const toggleAudioOnly = usePlayerStore((s) => s.toggleAudioOnly)

  const [addOpen, setAddOpen] = useState(false)
  const [copied, setCopied] = useState(false)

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

  if (!room || !roomCode) {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-4 text-center">
        <Loader2 className="size-8 animate-spin text-primary" />
        <p className="text-muted-foreground">
          {status === 'disconnected' ? 'Reconnecting to room…' : 'Joining room…'}
        </p>
        <Button variant="ghost" onClick={closeRoom}>
          Back to home
        </Button>
      </main>
    )
  }

  const { playback } = room
  const currentSong = room.playlist.find((s) => s.id === playback.songId) ?? null
  const videoId = playback.videoId
  const inSync = drift < 0.8
  const embedBlocked = embedError === 101 || embedError === 150 || embedError === 100 || embedError === 2
  const displayTime = isScrubbing ? scrubTime : currentTime
  const cover = currentSong?.thumbnail?.replace(/mqdefault|hqdefault|0\.jpg/, 'hqdefault.jpg')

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
    window.history.pushState({}, '', '/')
  }

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b bg-card/50">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Music2 className="size-5" />
            </div>
            <div>
              <h1 className="font-heading text-lg font-bold leading-tight">Music in Sync</h1>
              <p className="text-xs text-muted-foreground">Listen together, in real time</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void copyInvite()}>
              {copied ? <Check className="size-4" /> : <Link2 className="size-4" />}
              <span className="font-mono tracking-widest">{roomCode}</span>
              <span className="text-muted-foreground">{copied ? 'Copied' : 'Invite'}</span>
            </Button>

            <Badge variant={status === 'connected' ? 'secondary' : 'destructive'} className="gap-1.5">
              <Radio className="size-3" />
              {room.members.length} listening
            </Badge>

            <Button
              variant={audioOnly ? 'secondary' : 'ghost'}
              size="sm"
              onClick={toggleAudioOnly}
              aria-pressed={audioOnly}
            >
              {audioOnly ? <Headphones className="size-4" /> : <Video className="size-4" />}
              <span className="hidden sm:inline">{audioOnly ? 'Audio only' : 'Video'}</span>
            </Button>
            <ModeToggle />
            <Button variant="ghost" size="sm" onClick={leaveRoom}>
              <LogOut className="size-4" />
              Leave
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <Card className="relative overflow-hidden p-0">
            {/* Keep the player mounted in both modes so toggling never interrupts playback. */}
            <div
              className={
                audioOnly
                  ? 'pointer-events-none fixed -left-[10000px] top-0 size-[200px] opacity-0'
                  : 'relative aspect-video w-full bg-black'
              }
              aria-hidden={audioOnly}
            >
              {videoId ? (
                <VideoPlayer videoId={videoId} songId={playback.songId} />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                  <Music2 className="size-10 opacity-40" />
                  <p className="text-sm">Add a song to start playing together</p>
                  <Button size="sm" variant="secondary" onClick={() => setAddOpen(true)}>
                    Add a song
                  </Button>
                </div>
              )}
            </div>

            {audioOnly && (
              <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-4 bg-gradient-to-b from-card to-muted/60 p-6 text-center">
                {cover ? (
                  <img
                    src={cover}
                    alt=""
                    className="size-40 rounded-xl object-cover shadow-lg ring-1 ring-foreground/10 sm:size-48"
                  />
                ) : (
                  <div className="flex size-40 items-center justify-center rounded-xl bg-muted sm:size-48">
                    <Music2 className="size-12 text-muted-foreground/50" />
                  </div>
                )}
                <div className="max-w-md space-y-1">
                  <p className="truncate font-heading text-lg font-semibold">
                    {currentSong?.title ?? 'Nothing playing'}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {currentSong?.artist ?? 'Search or paste a link to queue the first track.'}
                  </p>
                </div>
                <Badge variant="secondary" className="gap-1">
                  <Headphones className="size-3" />
                  Audio only
                </Badge>
              </div>
            )}

            {videoId && !unlocked && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black/75 p-6 text-center backdrop-blur-sm">
                <Volume2 className="size-10 text-white" />
                <div className="max-w-sm space-y-1">
                  <p className="text-lg font-semibold text-white">Tap to enable audio</p>
                  <p className="text-sm text-white/70">
                    Browsers require one tap before playing sound. After that, playback stays in
                    sync with the room.
                  </p>
                </div>
                <Button size="lg" onClick={unlock}>
                  <Play className="size-4" />
                  Join playback
                </Button>
              </div>
            )}

            {videoId && unlocked && embedBlocked && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black/85 p-6 text-center">
                <p className="max-w-sm text-sm text-white/90">
                  This video can&apos;t be embedded in the player. Open it on YouTube Music or skip
                  to the next song.
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    onClick={() =>
                      window.open(
                        `https://music.youtube.com/watch?v=${videoId}`,
                        '_blank',
                        'noopener,noreferrer',
                      )
                    }
                  >
                    Open in YouTube Music
                    <ExternalLink className="size-4" />
                  </Button>
                  <Button
                    onClick={() => send({ type: 'playback', action: 'next' })}
                    disabled={room.playlist.length < 2}
                  >
                    <SkipForward className="size-4" />
                    Skip
                  </Button>
                </div>
              </div>
            )}
          </Card>

          <Card className="space-y-4 p-4">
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

            <div className="space-y-1.5">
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

            <div className="flex items-center justify-center gap-3">
              <Button
                size="icon"
                variant="secondary"
                aria-label="Previous"
                disabled={room.playlist.length === 0}
                onClick={() => send({ type: 'playback', action: 'prev' })}
              >
                <SkipBack className="size-5" />
              </Button>
              <Button
                size="lg"
                className="w-28"
                disabled={room.playlist.length === 0}
                onClick={() =>
                  send({ type: 'playback', action: playback.isPlaying ? 'pause' : 'play' })
                }
              >
                {playback.isPlaying ? <Pause className="size-5" /> : <Play className="size-5" />}
                {playback.isPlaying ? 'Pause' : 'Play'}
              </Button>
              <Button
                size="icon"
                variant="secondary"
                aria-label="Next"
                disabled={room.playlist.length === 0}
                onClick={() => send({ type: 'playback', action: 'next' })}
              >
                <SkipForward className="size-5" />
              </Button>
            </div>
            <p className="text-center text-xs text-muted-foreground">
              Anyone in this room can control playback and edit the queue.
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">In this room:</span>
              {room.members.map((member) => (
                <Badge key={member.id} variant="outline" className="gap-1">
                  {member.isHost && <Crown className="size-3 text-primary" />}
                  {member.name}
                  {member.id === clientId ? ' (you)' : ''}
                </Badge>
              ))}
            </div>
            <Separator className="my-3" />
            <p className="text-xs text-muted-foreground">
              Room state lives in server memory only — no accounts, no database, no saved sessions.
            </p>
          </Card>
        </div>

        <PlaylistPanel onAddClick={() => setAddOpen(true)} />
      </main>

      <AddSongDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onAdd={(payload) => send({ type: 'playlist:add', ...payload })}
      />
    </div>
  )
}
