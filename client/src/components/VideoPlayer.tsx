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
  const containerRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<VjsPlayer | null>(null)
  const currentVideoIdRef = useRef(videoId)
  const attach = usePlayerStore((s) => s.attach)
  const beginScrub = usePlayerStore((s) => s.beginScrub)
  const commitScrub = usePlayerStore((s) => s.commitScrub)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // Video.js owns the <video> element outright: creating a player wraps
    // and moves the element, and dispose() removes nodes from the tree.
    // A React-rendered <video> is destroyed by that on remount (StrictMode
    // double-mount in dev left it detached: "element not in DOM", no
    // iframe, player never ready). Create a fresh element per mount and
    // let React own only the empty container.
    const el = document.createElement('video')
    el.className = 'video-js h-full w-full'
    el.playsInline = true
    container.appendChild(el)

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
      try {
        player.dispose()
      } catch {
        // Player may already be gone on remount; clearing below is enough.
      }
      container.replaceChildren()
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

  // NOTE: no data-vjs-player attribute here. Video.js "ingests" a parent
  // carrying it (adopts it as the player element), and dispose() then
  // removes that parent from the document — destroying this React-owned
  // container on unmount/remount. Without it, Video.js creates its own
  // wrapper inside the container and dispose only removes the wrapper.
  return <div ref={containerRef} className="h-full w-full" />
}
