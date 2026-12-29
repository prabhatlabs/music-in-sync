import { useEffect, useRef } from 'react'
import { usePlayerStore } from '@/stores/playerStore'

interface YouTubeFrameProps {
  videoId: string
  songId: string | null
}

export function YouTubeFrame({ videoId, songId }: YouTubeFrameProps) {
  const ref = useRef<HTMLIFrameElement>(null)
  const attach = usePlayerStore((s) => s.attach)

  useEffect(() => {
    const iframe = ref.current
    attach(iframe, videoId, songId)
    return () => attach(null, null, null)
  }, [videoId, songId, attach])

  const src = `https://www.youtube.com/embed/${videoId}?enablejsapi=1&controls=0&modestbranding=1&rel=0&playsinline=1&origin=${encodeURIComponent(window.location.origin)}`

  return (
    <iframe
      ref={ref}
      key={`${songId ?? 'none'}:${videoId}`}
      className="h-full w-full"
      src={src}
      title="YouTube Music player"
      allow="autoplay; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowFullScreen
    />
  )
}
