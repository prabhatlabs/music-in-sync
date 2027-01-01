import { VideoPlayer } from '@/components/player/VideoPlayer'
import { LyricsContent } from '@/components/room/LyricsContent'
import { AmbienceGlow } from '@/components/room/player/AmbienceGlow'
import { Button } from '@/components/ui/button'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useImagePalette } from '@/lib/imageColors'
import { cn } from '@/lib/utils'
import { useDialogStore } from '@/stores/dialogStore'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'
import type { Song } from '@music-in-sync/shared'
import { isEmbedBlockedError } from '@music-in-sync/shared'
import { ExternalLink, Music2, Play, Plus, SkipForward, Volume2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'

const MODE_TRANSITION_MS = 520

interface AudioOnlyViewProps {
  song: Song | null
  canControl: boolean
  shown: boolean
}

function audioStageHeight(): number {
  return Math.round(window.innerHeight * 0.62)
}

function AudioOnlyView({ song, canControl, shown }: AudioOnlyViewProps) {
  const open = useDialogStore((s) => s.open)

  return (
    <div className="relative z-10 flex h-full w-full flex-col overflow-hidden rounded-t-2xl">
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col px-2 py-3 transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:px-3 md:py-4',
          shown
            ? 'translate-x-0 translate-y-0 opacity-100'
            : 'translate-y-[1.15rem] opacity-0 md:translate-x-6 md:translate-y-0',
        )}
      >
        {!song ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <Music2 className="size-10 opacity-40" />
            <p className="text-sm">Add a song to start playing together</p>
            <Button size="sm" variant="secondary" onClick={() => open('addSong')} disabled={!canControl}>
              <Plus />
              Add a song
            </Button>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-hidden rounded-xl ">
            <LyricsContent align="start" variant="stage" />
          </div>
        )}
      </div>
    </div>
  )
}

export function VideoSection() {
  const open = useDialogStore((s) => s.open)
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)
  const send = useRoomStore((s) => s.send)
  const reduceMotion = usePrefersReducedMotion()

  const unlocked = usePlayerStore((s) => s.unlocked)
  const unlock = usePlayerStore((s) => s.unlock)
  const embedError = usePlayerStore((s) => s.embedError)
  const audioOnly = usePlayerStore((s) => s.audioOnly)

  const currentSong = room?.playlist.find((s) => s.id === room.playback.songId) ?? null
  // Light and dark each get their own ambience palette from the same artwork.
  const palette = useImagePalette(currentSong?.thumbnail)

  const stageRef = useRef<HTMLDivElement>(null)
  const [stageHeight, setStageHeight] = useState<number | null>(null)
  const [audioMounted, setAudioMounted] = useState(audioOnly)
  const [audioShown, setAudioShown] = useState(audioOnly)

  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return

    const update = () => {
      const width = stage.clientWidth
      setStageHeight(audioOnly ? audioStageHeight() : Math.round(width * (9 / 16)))
    }

    update()
    const observer = new ResizeObserver(update)
    observer.observe(stage)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [audioOnly])

  useLayoutEffect(() => {
    if (audioOnly) {
      setAudioMounted(true)
      if (reduceMotion) {
        setAudioShown(true)
        return
      }
      const frame = requestAnimationFrame(() => setAudioShown(true))
      return () => cancelAnimationFrame(frame)
    }

    setAudioShown(false)
    if (reduceMotion) {
      setAudioMounted(false)
      return
    }
    const timer = window.setTimeout(() => setAudioMounted(false), MODE_TRANSITION_MS)
    return () => window.clearTimeout(timer)
  }, [audioOnly, reduceMotion])

  if (!room) return null

  const { playback } = room
  const canControl = room.controlMode === 'all' || room.hostId === clientId
  const videoId = playback.videoId
  const embedBlocked = isEmbedBlockedError(embedError)

  // Ambient halo intensity: full while playing, dimmed when paused or still
  // locked behind the tap-to-enable overlay, off for embed-blocked errors
  // and when nothing is loaded (the fallback palette is a muddy grey tint).
  const ambientOpacity =
    !currentSong || embedBlocked ? 0 : videoId && !unlocked ? 0.25 : playback.isPlaying ? 1 : 0.55
  const ambientPlaying = playback.isPlaying && unlocked && !embedBlocked && !!currentSong

  return (
    <div
      ref={stageRef}
      className={cn(
        'relative isolate w-full rounded-t-2xl transition-[height] duration-[520ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
        stageHeight == null && (audioOnly ? 'h-[62svh]' : 'aspect-video'),
      )}
      style={stageHeight != null ? { height: stageHeight } : undefined}
    >
      {ambientOpacity > 0 && (
        <AmbienceGlow
          key={`${audioOnly ? 'audio' : 'video'}-${currentSong?.id ?? 'none'}`}
          palette={palette}
          thumbnails={currentSong?.thumbnail}
          variant={audioOnly ? 'audio' : 'video'}
          playing={ambientPlaying}
          opacity={ambientOpacity}
        />
      )}

      {videoId ? (
        <div
          className={
            audioOnly
              ? 'pointer-events-none fixed -left-[10000px] top-0 size-50 opacity-0'
              : 'relative z-10 h-full w-full overflow-hidden rounded-t-2xl transition-opacity duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
          }
          data-shown={audioOnly ? undefined : 'true'}
          aria-hidden={audioOnly || undefined}
        >
          <VideoPlayer videoId={videoId} songId={playback.songId} />
        </div>
      ) : (
        !audioOnly && (
          <div className="relative z-10 flex h-full flex-col items-center justify-center gap-2 rounded-t-2xl bg-linear-to-b from-60% from-secondary/40 text-center text-muted-foreground transition-opacity duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none">
            <Music2 className="size-10 opacity-40" />
            <p className="text-sm">Add a song to start playing together</p>
            <Button size="sm" variant="secondary" onClick={() => open('addSong')} disabled={!canControl}>
              <Plus />
              Add a song
            </Button>
          </div>
        )
      )}

      {audioMounted && (
        <div
          className={cn(
            'absolute inset-0 z-10',
            !audioShown && 'pointer-events-none',
          )}
        >
          <AudioOnlyView
            song={currentSong}
            canControl={canControl}
            shown={audioShown}
          />
        </div>
      )}

      {videoId && !unlocked && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 rounded-t-2xl bg-black/75 p-6 text-center backdrop-blur-sm">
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
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 rounded-t-2xl bg-black/85 p-6 text-center">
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
