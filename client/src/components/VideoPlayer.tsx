import videojs from 'video.js'
import 'videojs-youtube'
import { useEffect, useRef } from 'react'
import { setCurrentSongId, usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'

type VjsPlayer = ReturnType<typeof videojs>

interface VideoPlayerProps {
  videoId: string
  songId: string | null
}

function youtubeSource(videoId: string) {
  return {
    src: `https://www.youtube.com/watch?v=${videoId}`,
    type: 'video/youtube',
  }
}

export function VideoPlayer({ videoId, songId }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const playerRef = useRef<VjsPlayer | null>(null)
  const currentVideoIdRef = useRef(videoId)
  const attach = usePlayerStore((s) => s.attach)
  const beginScrub = usePlayerStore((s) => s.beginScrub)
  const commitScrub = usePlayerStore((s) => s.commitScrub)

  useEffect(() => {
    const el = videoRef.current
    if (!el) return

    const player = videojs(el, {
      techOrder: ['youtube'],
      sources: [youtubeSource(currentVideoIdRef.current)],
      ytControls: false,
      controls: true,
      autoplay: false,
      preload: 'auto',
      fluid: false,
      fill: true,
      controlBar: {
        pictureInPictureToggle: false,
        playbackRateMenuButton: false,
        chaptersButton: false,
        descriptionsButton: false,
        subtitlesButton: false,
        captionsButton: false,
        audioTrackButton: false,
        theaterModeToggle: false,
        remainingTimeDisplay: false,
      },
      userActions: {
        hotkeys: false,
        doubleClick: false,
      },
    })
    playerRef.current = player
    attach(player)
    setCurrentSongId(songId)

    // Seek via the Video.js control bar: broadcast once on release, never mid-drag.
    const dom = player.el()
    const onPointerDown = (event: Event) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.vjs-progress-control')) {
        beginScrub()
      } else if (target?.closest('.vjs-play-control, .vjs-big-play-button')) {
        useRoomStore
          .getState()
          .send({ type: 'playback', action: player.paused() ? 'play' : 'pause' })
      }
    }
    const onPointerUp = () => {
      if (!usePlayerStore.getState().isScrubbing) return
      const seekBar = (player as unknown as { seekBar?: { getPercent?: () => number } }).seekBar
      const percent = typeof seekBar?.getPercent === 'function' ? seekBar.getPercent() : null
      const duration = player.duration() ?? 0
      const fromBar = percent !== null && duration > 0 ? percent * duration : null
      commitScrub(fromBar ?? (player.currentTime() ?? 0))
    }
    dom.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointerup', onPointerUp)

    return () => {
      dom.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      attach(null)
      player.dispose()
      playerRef.current = null
    }
    // The player is created once; song changes go through player.src().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attach, beginScrub, commitScrub])

  useEffect(() => {
    if (currentVideoIdRef.current === videoId) return
    currentVideoIdRef.current = videoId
    playerRef.current?.src(youtubeSource(videoId))
    setCurrentSongId(songId)
  }, [videoId, songId])

  return (
    <div data-vjs-player className="h-full w-full">
      <video ref={videoRef} className="video-js h-full w-full" playsInline />
    </div>
  )
}
