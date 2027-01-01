import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useLyrics } from '@/hooks/useLyrics'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'
import { cn } from '@/lib/utils'
import type { LyricsSource } from '@music-in-sync/shared'
import { Loader2, Music2, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { SyncedLyrics } from './SyncedLyrics'

function sourceName(source: LyricsSource): string {
  if (source === 'lrclib') return 'LRCLIB'
  if (source === 'jiosaavn') return 'JioSaavn'
  if (source === 'youtube') return 'YouTube Music'
  return 'Lyrics.ovh'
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

export default function LyricsCard() {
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

  const source = result && result.status !== 'not-found' ? result.source : null
  const showingSynced = result?.status === 'found' && result.kind === 'synced'
  const paraClassName = "text-sm text-muted-foreground flex flex-col items-center justify-center"

  return (
    <Card className="p-2 md:p-4 gap-2 md:gap-4 ">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-heading lg:text-lg font-semibold">Lyrics</h2>
          {result && result.status === 'found' && (
            <p className="truncate text-xs text-muted-foreground">
              {result.trackName} · {result.artistName}
            </p>
          )}
        </div>
        {result?.status === 'found' && result.kind === 'synced' && (
          <Badge variant="outline" className="shrink-0">
            Synced
          </Badge>
        )}
        {result?.status === 'found' && result.kind === 'plain' && (
          <Badge variant="secondary" className="shrink-0">
            Not synced
          </Badge>
        )}
        {result?.status === 'instrumental' && (
          <Badge variant="secondary" className="shrink-0">
            Instrumental
          </Badge>
        )}
      </div>

      <div
        className={cn(
          'relative h-90 w-full rounded-xl bg-muted text-center',
          showingSynced
            ? 'overflow-hidden p-0'
            : 'flex items-center justify-center p-2 lg:p-4',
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
              <span>
                No lyrics found for this track.
              </span>
              <span>
                Searched LRCLIB, JioSaavn, YouTube Music &amp; Lyrics.ovh
              </span>
            </p>
        ) : result.status === 'instrumental' ? (
          <p className={paraClassName}>
            This track is instrumental — no lyrics to show.
          </p>
        ) : result.kind === 'synced' ? (
          room ? (
            <SyncedLyrics
              lines={result.syncedLines}
              playback={room.playback}
              clockOffset={clockOffset}
              onSeek={
                room && (room.controlMode === 'all' || room.hostId === clientId)
                  ? seekTo
                  : () => {}
              }
            />
          ) : null
        ) : (
          <div className="max-h-80 overflow-y-auto w-full">
            <p className="whitespace-pre-line text-sm w-full leading-6 text-foreground/90">
              {result.plainLyrics}
            </p>
          </div>
        )}

        {source && (
          <p className="text-right text-[10px] md:text-xs text-muted-foreground/50 absolute bottom-1 right-2">
            Lyrics from {sourceName(source)}
          </p>
        )}
      </div>
    </Card>
  )
}
