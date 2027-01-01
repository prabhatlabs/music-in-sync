import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { useLyrics } from '@/hooks/useLyrics'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'
import type { LyricsSource } from '@music-in-sync/shared'
import { LyricsContent } from './LyricsContent'

function sourceName(source: LyricsSource): string {
  if (source === 'lrclib') return 'LRCLIB'
  if (source === 'jiosaavn') return 'JioSaavn'
  if (source === 'youtube') return 'YouTube Music'
  return 'Lyrics.ovh'
}

export default function LyricsCard() {
  const room = useRoomStore((s) => s.room)
  const playerDuration = usePlayerStore((s) => s.duration)

  const currentSong =
    room?.playlist.find((song) => song.id === room.playback.songId) ?? null
  const { result } = useLyrics(currentSong, playerDuration)

  const source = result && result.status !== 'not-found' ? result.source : null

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

      <div className="relative">
        <LyricsContent align="center" variant="card" />
        {source && (
          <p className="text-right text-[10px] md:text-xs text-muted-foreground/50 absolute bottom-1 right-2">
            Lyrics from {sourceName(source)}
          </p>
        )}
      </div>
    </Card>
  )
}
