import { useState } from 'react'
import { proxiedImage } from '@/lib/images'

interface CoverImageProps {
  src: string | null | undefined
  alt?: string
  className?: string
  fallbackSrc?: string
  draggable?: boolean
}

export function CoverImage({
  src,
  alt = '',
  className,
  fallbackSrc,
  draggable,
}: CoverImageProps) {
  const [current, setCurrent] = useState(src ?? '')
  const [triedFallback, setTriedFallback] = useState(false)
  const [prevSrc, setPrevSrc] = useState(src)

  // Follow prop changes (e.g. the audio-only placeholder when the track
  // changes) instead of keeping the first image forever.
  if (src !== prevSrc) {
    setPrevSrc(src)
    setCurrent(src ?? '')
    setTriedFallback(false)
  }

  const proxied = proxiedImage(current)

  function handleError() {
    if (triedFallback) return
    setTriedFallback(true)
    if (fallbackSrc) {
      setCurrent(fallbackSrc)
    } else if (current.includes('hqdefault')) {
      setCurrent(current.replace('hqdefault', 'mqdefault'))
    } else if (current.includes('mqdefault')) {
      setCurrent(current.replace('mqdefault', '0'))
    }
  }

  if (!current) return null

  return (
    <img
      src={proxied}
      alt={alt}
      className={className}
      loading="lazy"
      draggable={draggable}
      onError={handleError}
    />
  )
}
