import { Button } from '@/components/ui/button'
import { useLyrics } from '@/hooks/useLyrics'
import { cn } from '@/lib/utils'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'
import { Loader2, Music2, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { LyricsScroller } from './LyricsScroller'
import {
  splitPlainLyrics,
  toSyncedScrollerLines,
  type LyricsAlign,
  type LyricsVariant,
} from './lyricsStyles'

export type { LyricsAlign, LyricsVariant }

interface LyricsContentProps {
  align?: LyricsAlign
  variant?: LyricsVariant
}

function RetryButton({
  retryAfterSeconds,
  onRetry,
}: {
  retryAfterSeconds: number | null
  onRetry: () => void
}) {
  const [secondsLeft, setSecondsLeft] = useState(retryAfterSeconds ?? 0)
  const coolingDown = secondsLeft > 0

  useEffect(() => {
    if (!coolingDown) return
    const timer = setInterval(() => {
      setSecondsLeft((seconds) => Math.max(0, seconds - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [coolingDown])

  return (
    <Button size="sm" variant="secondary" disabled={coolingDown} onClick={onRetry}>
      <RefreshCw className="size-3.5" />
      {coolingDown ? `Try again in ${secondsLeft}s` : 'Try again'}
    </Button>
  )
}

export function LyricsContent({
  align = 'center',
  variant = 'card',
}: LyricsContentProps) {
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)
  const clockOffset = useRoomStore((s) => s.clockOffset)
  const seekTo = usePlayerStore((s) => s.seekTo)
  const playerDuration = usePlayerStore((s) => s.duration)

  const currentSong =
    room?.playlist.find((song) => song.id === room.playback.songId) ?? null
  const { status, result, error, retryAfterSeconds, retry } = useLyrics(
    currentSong,
    playerDuration,
  )

  const showingLyrics = result?.status === 'found'
  const start = align === 'start'
  const stage = variant === 'stage'
  const paraClassName = cn(
    'flex flex-col gap-2 text-sm text-muted-foreground',
    start ? 'items-start justify-center text-left' : 'items-center justify-center text-center',
  )
  const canSeek = Boolean(room && (room.controlMode === 'all' || room.hostId === clientId))

  return (
    <div
      className={cn(
        'relative w-full',
        stage ? 'h-full' : 'h-90 rounded-xl bg-muted',
        start ? 'text-left' : 'text-center',
        showingLyrics
          ? 'overflow-hidden p-0'
          : cn(
              'flex p-2 lg:p-4',
              start ? 'items-center justify-start' : 'items-center justify-center',
            ),
      )}
    >
      {!currentSong ? (
        <p className={paraClassName}>
          <Music2 className="size-4" />
          Play a track to see its lyrics.
        </p>
      ) : status === 'idle' || status === 'loading' ? (
        <p className={paraClassName}>
          <Loader2 className="size-4 animate-spin" />
        </p>
      ) : status === 'error' ? (
        <p className={paraClassName}>
          {error ?? 'Lyrics are temporarily unavailable.'}
          <RetryButton
            key={retryAfterSeconds ?? 'none'}
            retryAfterSeconds={retryAfterSeconds}
            onRetry={retry}
          />
        </p>
      ) : !result ? (
        <p className={paraClassName}>No lyrics found for this track.</p>
      ) : result.status === 'not-found' ? (
        <p className={paraClassName}>
          <span>No lyrics found for this track.</span>
          <span>Searched LRCLIB, JioSaavn, YouTube Music &amp; Lyrics.ovh</span>
        </p>
      ) : result.status === 'instrumental' ? (
        <p className={paraClassName}>This track is instrumental — no lyrics to show.</p>
      ) : result.kind === 'synced' ? (
        room ? (
          <LyricsScroller
            lines={toSyncedScrollerLines(result.syncedLines)}
            playback={room.playback}
            clockOffset={clockOffset}
            align={align}
            onSeek={canSeek ? seekTo : () => {}}
          />
        ) : null
      ) : (
        <LyricsScroller lines={splitPlainLyrics(result.plainLyrics)} align={align} />
      )}
    </div>
  )
}
