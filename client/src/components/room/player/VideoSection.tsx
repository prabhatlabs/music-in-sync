import type { Song } from '@music-in-sync/shared'
import { isEmbedBlockedError } from '@music-in-sync/shared'
import { ExternalLink, Headphones, Music2, Play, Plus, SkipForward, Volume2 } from 'lucide-react'
import { CoverImage } from '@/components/player/CoverImage'
import { VideoPlayer } from '@/components/player/VideoPlayer'
import { AudioGradientBackground } from '@/components/room/player/AudioGradientBackground'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useImagePalette } from '@/lib/imageColors'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'

interface VideoSectionProps {
  onAddClick: () => void
}

interface AudioOnlyViewProps {
  song: Song | null
  canControl: boolean
  onAddClick: () => void
}

function AudioOnlyView({ song, canControl, onAddClick }: AudioOnlyViewProps) {
  const palette = useImagePalette(song?.thumbnail)
  const hasCover = (song?.thumbnail.length ?? 0) > 0

  return (
    <div className="relative flex aspect-video w-full flex-col items-center justify-center overflow-hidden p-6 text-center">
      <AudioGradientBackground palette={palette} />

      <div className="relative flex flex-col items-center gap-4">
        {song && hasCover ? (
          <div
            className="rounded-xl"
            style={{ boxShadow: `0 24px 60px -12px ${palette.glow}` }}
          >
            <CoverImage
              thumbnails={song.thumbnail}
              size="lg"
              alt=""
              className="size-40 rounded-xl object-cover shadow-2xl ring-1 ring-foreground/15 sm:size-48"
            />
          </div>
        ) : (
          <div className="flex size-40 items-center justify-center rounded-xl bg-background/20 backdrop-blur-sm sm:size-48">
            <Music2 className="size-12 text-foreground/50" />
          </div>
        )}

        {song ? (
          <Badge variant="secondary" className="gap-1">
            <Headphones className="size-3" />
            Audio only
          </Badge>
        ) : (
          <div className='space-y-2'>
            <p className="text-sm font-medium" style={{ color: palette.foreground }}>
              Add a song to start playing together
            </p>
            <Button size="sm" variant="secondary" onClick={onAddClick} disabled={!canControl}>
              <Plus />
              Add a song
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

export function VideoSection({ onAddClick }: VideoSectionProps) {
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)
  const send = useRoomStore((s) => s.send)

  const unlocked = usePlayerStore((s) => s.unlocked)
  const unlock = usePlayerStore((s) => s.unlock)
  const embedError = usePlayerStore((s) => s.embedError)
  const audioOnly = usePlayerStore((s) => s.audioOnly)

  if (!room) return null

  const { playback } = room
  const canControl = room.controlMode === 'all' || room.hostId === clientId
  const currentSong = room.playlist.find((s) => s.id === playback.songId) ?? null
  const videoId = playback.videoId
  const embedBlocked = isEmbedBlockedError(embedError)

  return (
    <div className="relative aspect-video w-full">
      {videoId ? (
        <div
          className={
            audioOnly
              ? 'pointer-events-none fixed -left-[10000px] top-0 size-[200px] opacity-0'
              : 'relative aspect-video w-full bg-black'
          }
          aria-hidden={audioOnly || undefined}
        >
          <VideoPlayer videoId={videoId} songId={playback.songId} />
        </div>
      ) : (
        !audioOnly && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <Music2 className="size-10 opacity-40" />
            <p className="text-sm">Add a song to start playing together</p>
            <Button size="sm" variant="secondary" onClick={onAddClick} disabled={!canControl}>
              <Plus />
              Add a song
            </Button>
          </div>
        )
      )}

      {audioOnly && (
        <AudioOnlyView
          song={currentSong}
          canControl={canControl}
          onAddClick={onAddClick}
        />
      )}

      {videoId && !unlocked && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black/75 p-6 text-center backdrop-blur-sm">
          <Volume2 className="size-10 text-white" />
          <div className="max-w-sm space-y-1">
            <p className="text-lg font-semibold text-white">Tap to enable audio</p>
            <p className="text-sm text-white/70">
              Browsers require one tap before playing sound. After that, playback stays in sync
              with the room.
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
            This video can&apos;t be embedded in the player. Open it on YouTube Music or skip to
            the next song.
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
              disabled={room.playlist.length < 2 || !canControl}
            >
              <SkipForward className="size-4" />
              Skip
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
