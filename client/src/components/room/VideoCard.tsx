import { ExternalLink, Headphones, Music2, Play, Plus, SkipForward, Volume2 } from 'lucide-react'
import { CoverImage } from '@/components/player/CoverImage'
import { VideoPlayer } from '@/components/player/VideoPlayer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'

interface VideoCardProps {
  onAddClick: () => void
}

export default function VideoCard({ onAddClick }: VideoCardProps) {
  const room = useRoomStore((s) => s.room)
  const send = useRoomStore((s) => s.send)

  const unlocked = usePlayerStore((s) => s.unlocked)
  const unlock = usePlayerStore((s) => s.unlock)
  const embedError = usePlayerStore((s) => s.embedError)
  const audioOnly = usePlayerStore((s) => s.audioOnly)

  if (!room) return null

  const { playback } = room
  const currentSong = room.playlist.find((s) => s.id === playback.songId) ?? null
  const videoId = playback.videoId
  const embedBlocked =
    embedError === 101 || embedError === 150 || embedError === 100 || embedError === 2

  return (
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
            <Button size="sm" variant="secondary" onClick={onAddClick}>
              <Plus />
              Add a song
            </Button>
          </div>
        )}
      </div>

      {audioOnly && (
        <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-4 bg-gradient-to-b from-card to-muted/60 p-6 text-center">
          {currentSong ? (
            <CoverImage
              thumbnails={currentSong.thumbnail}
              size="lg"
              alt=""
              className="size-40 rounded-xl object-cover shadow-lg ring-1 ring-foreground/10 sm:size-48"
            />
          ) : (
            <div className="flex size-40 items-center justify-center rounded-xl bg-muted sm:size-48">
              <Music2 className="size-12 text-muted-foreground/50" />
            </div>
          )}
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
              disabled={room.playlist.length < 2}
            >
              <SkipForward className="size-4" />
              Skip
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}
