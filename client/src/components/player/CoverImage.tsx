import type { Thumbnail } from '@music-in-sync/shared'
import { useState } from 'react'
import { proxiedImage } from '@/lib/images'

interface CoverImageProps {
  thumbnails: Thumbnail[]
  size?: Thumbnail['size']
  alt?: string
  className?: string
  draggable?: boolean
}

function orderedUrls(thumbnails: Thumbnail[], preferred: Thumbnail['size']): string[] {
  // Lists/search only ever render the small thumbnail; the audio-only cover
  // uses the large one and falls back to small if it fails to load.
  const ordered =
    preferred === 'lg'
      ? [
          ...thumbnails.filter((thumbnail) => thumbnail.size === 'lg'),
          ...thumbnails.filter((thumbnail) => thumbnail.size === 'sm'),
        ]
      : thumbnails.filter((thumbnail) => thumbnail.size === 'sm')
  const urls: string[] = []
  for (const thumbnail of ordered) {
    if (thumbnail.url && !urls.includes(thumbnail.url)) urls.push(thumbnail.url)
  }
  return urls
}

export function CoverImage({
  thumbnails,
  size = 'sm',
  alt = '',
  className,
  draggable,
}: CoverImageProps) {
  const urls = orderedUrls(thumbnails, size)
  const key = urls.join('|')
  const [state, setState] = useState({ key, index: 0 })

  // Follow prop changes (e.g. the audio-only cover when the track changes)
  // instead of keeping a previous fallback index forever.
  if (state.key !== key) {
    setState({ key, index: 0 })
  }
  const index = state.key === key ? state.index : 0
  const current = urls[index]
  if (!current) return null

  return (
    <img
      src={proxiedImage(current)}
      alt={alt}
      className={className}
      loading="lazy"
      draggable={draggable}
      onError={() => {
        setState({
          key,
          index: Math.min((state.key === key ? state.index : 0) + 1, urls.length),
        })
      }}
    />
  )
}
