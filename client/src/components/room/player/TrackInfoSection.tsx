import { LandingEyebrow } from '@/components/home/LandingEyebrow'
import { CoverImage } from '@/components/player/CoverImage'
import { Slider } from '@/components/ui/slider'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'
import { type Song } from '@music-in-sync/shared'
import { Music2 } from 'lucide-react'
import { useEffect, useState } from 'react'

const UPCOMING_WINDOW_S = 80
const UPCOMING_SLOT_S = 20
const TRACK_SWAP_MS = 520

interface TrackFace {
  song: Song | null
  upcoming: boolean
}

function nextQueueSong(
  playlist: Song[],
  currentSongId: string | null,
  loopQueue: boolean,
): Song | null {
  if (!currentSongId || playlist.length === 0) return null
  const index = playlist.findIndex((song) => song.id === currentSongId)
  if (index < 0) return null
  const next = playlist[index + 1] ?? (loopQueue ? playlist[0] : undefined)
  if (!next || next.id === currentSongId) return null
  return next
}

function shouldShowUpcoming(remainingS: number): boolean {
  if (!(remainingS > 0) || remainingS > UPCOMING_WINDOW_S) return false
  return Math.ceil(remainingS / UPCOMING_SLOT_S) % 2 === 0
}

function faceKey(face: TrackFace): string {
  return `${face.upcoming ? 'up' : 'now'}:${face.song?.id ?? 'none'}`
}

function songSubtitle(song: Song | null): string {
  if (!song) return 'Search or paste a link to queue the first track.'
  return `${song.artist}${song.addedBy ? ` · added by ${song.addedBy}` : ''}`
}

function TrackCover({ song }: { song: Song | null }) {
  if (song && song.thumbnail.length > 0) {
    return (
      <CoverImage
        thumbnails={song.thumbnail}
        size="lg"
        alt=""
        className="size-14 shrink-0 rounded-lg object-cover shadow-sm md:size-20 lg:size-24"
      />
    )
  }

  return (
    <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted md:size-20 lg:size-24">
      <Music2 className="size-4 text-muted-foreground" />
    </div>
  )
}

function TrackIdentity({ face }: { face: TrackFace }) {
  const { song, upcoming } = face

  return (
    <div className="flex min-w-0 items-center gap-3">
      <TrackCover song={song} />
      <div className="min-w-0">
        <LandingEyebrow>
          {upcoming ? 'Up next' : song ? 'Now playing' : 'Room player'}
        </LandingEyebrow>
        <h2
          className="truncate font-heading text-lg font-semibold tracking-tight md:text-xl"
          title={song?.title}
        >
          {song?.title ?? 'Nothing playing'}
        </h2>
        <p className="min-h-5 truncate text-sm text-muted-foreground">{songSubtitle(song)}</p>
      </div>
    </div>
  )
}

export function TrackInfoSection() {
  const room = useRoomStore((s) => s.room)
  const reduceMotion = usePrefersReducedMotion()

  useEffect(() => {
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

  const currentTime = usePlayerStore((s) => s.currentTime)
  const scrubTime = usePlayerStore((s) => s.scrubTime)
  const isScrubbing = usePlayerStore((s) => s.isScrubbing)
  const beginScrub = usePlayerStore((s) => s.beginScrub)
  const updateScrub = usePlayerStore((s) => s.updateScrub)
  const commitScrub = usePlayerStore((s) => s.commitScrub)
  const duration = usePlayerStore((s) => s.duration)

  const currentSong = room?.playlist.find((s) => s.id === room.playback.songId) ?? null
  const displayTime = isScrubbing ? scrubTime : currentTime
  const remainingS = duration > 0 ? duration - displayTime : 0
  const upcomingSong = room
    ? nextQueueSong(room.playlist, room.playback.songId, room.loopQueue)
    : null
  const showUpcoming = Boolean(upcomingSong && shouldShowUpcoming(remainingS))
  const face: TrackFace = {
    song: showUpcoming && upcomingSong ? upcomingSong : currentSong,
    upcoming: showUpcoming,
  }
  const key = faceKey(face)

  const [seenKey, setSeenKey] = useState(key)
  const [prevFace, setPrevFace] = useState(face)
  const [outgoing, setOutgoing] = useState<TrackFace | null>(null)
  const [incoming, setIncoming] = useState<TrackFace | null>(null)
  const [forward, setForward] = useState(true)

  if (key !== seenKey) {
    setSeenKey(key)
    setPrevFace(face)
    setForward(face.upcoming || prevFace.upcoming === face.upcoming)
    if (reduceMotion) {
      setOutgoing(null)
      setIncoming(null)
    } else {
      setOutgoing(prevFace)
      setIncoming(face)
    }
  }

  useEffect(() => {
    if (!outgoing) return
    const timer = window.setTimeout(() => {
      setOutgoing(null)
      setIncoming(null)
    }, TRACK_SWAP_MS)
    return () => window.clearTimeout(timer)
  }, [outgoing])

  if (!room) return null

  const { playback } = room
  const leaving = key !== seenKey ? prevFace : outgoing
  const shown = key !== seenKey ? face : (incoming ?? face)
  const swapping = leaving != null
  const swapForward = key !== seenKey ? face.upcoming || prevFace.upcoming === face.upcoming : forward

  return (
    <div className="space-y-2">
      <div>
        <div className="track-swap-stage relative min-w-0 flex-1">
          {leaving && (
            <div
              aria-hidden="true"
              className={cn(
                'track-swap-layer pointer-events-none absolute inset-0',
                swapForward ? 'track-swap-out-left' : 'track-swap-out-right',
              )}
            >
              <TrackIdentity face={leaving} />
            </div>
          )}
          <div
            className={cn(
              'track-swap-layer',
              swapping && (swapForward ? 'track-swap-in-right' : 'track-swap-in-left'),
            )}
          >
            <TrackIdentity face={shown} />
          </div>
        </div>
      </div>

      <Slider
        value={[duration > 0 ? Math.min(displayTime, duration) : 0]}
        max={duration || 1}
        step={1}
        disabled={!playback.videoId || duration <= 0}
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
  )
}
