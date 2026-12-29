import videojs from 'video.js'
import 'videojs-youtube'
import { useEffect, useRef } from 'react'
import { loadVideo, usePlayerStore } from '@/stores/playerStore'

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
  const attach = usePlayerStore((s) => s.attach)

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
      sources: [youtubeSource(videoId)],
      ytControls: false,
      // No player chrome: all transport (play/pause/seek/skip) is driven by
      // the room controls below the player, so the Video.js control bar and
      // big play button stay hidden.
      controls: false,
      autoplay: false,
      preload: 'auto',
      fluid: false,
      fill: true,
      userActions: {
        // Clicking the video surface must not toggle playback locally —
        // only the room controls may change shared playback state.
        click: false,
        hotkeys: false,
        doubleClick: false,
      },
    })
    attach(player)
    loadVideo(videoId, songId)

    return () => {
      attach(null)
      try {
        player.dispose()
      } catch {
        // Player may already be gone on remount; clearing below is enough.
      }
      container.replaceChildren()
    }
    // The player is created once; song changes go through player.src().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attach])

  // Keep the loaded video matched to the room's current item. loadVideo
  // no-ops when the ids are unchanged, and sync() can also trigger it.
  useEffect(() => {
    loadVideo(videoId, songId)
  }, [videoId, songId])

  // NOTE: no data-vjs-player attribute here. Video.js "ingests" a parent
  // carrying it (adopts it as the player element), and dispose() then
  // removes that parent from the document — destroying this React-owned
  // container on unmount/remount. Without it, Video.js creates its own
  // wrapper inside the container and dispose only removes the wrapper.
  return <div ref={containerRef} className="h-full w-full" />
}
