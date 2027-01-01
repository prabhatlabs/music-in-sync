import type { Thumbnail } from '@music-in-sync/shared'
import { useState } from 'react'
import type { ThemePalette } from '@/lib/imageColors'
import { proxiedImage } from '@/lib/images'
import { cn } from '@/lib/utils'

interface AmbienceGlowProps {
  palette: ThemePalette
  /** Song artwork; only used for the thumbnail layer in video variant. */
  thumbnails?: Thumbnail[] | null
  variant: 'video' | 'audio'
  /** Steady scale breathing runs only while the room is actually playing. */
  playing: boolean
  /** 0–1 multiplier on the whole glow (1 playing, ~0.55 paused, ~0.25 locked). */
  opacity: number
}

/**
 * Small ordered URLs for the glow layer: prefer the 320px thumbnail (cheap
 * to decode, and the heavy blur hides the upscale; also avoids the
 * maxresdefault 120x90 placeholder some videos without HD thumbs return),
 * falling back to the large one if the small one is missing.
 */
function glowThumbnailUrls(thumbnails: Thumbnail[] | null | undefined): string[] {
  if (!thumbnails?.length) return []
  const ordered = [
    ...thumbnails.filter((thumbnail) => thumbnail.size === 'sm'),
    ...thumbnails.filter((thumbnail) => thumbnail.size === 'lg'),
  ]
  const urls: string[] = []
  for (const thumbnail of ordered) {
    if (thumbnail.url && !urls.includes(thumbnail.url)) urls.push(thumbnail.url)
  }
  return urls
}

function AmbientThumbnail({ urls }: { urls: string[] }) {
  const [index, setIndex] = useState(0)
  const url = urls[index]
  if (!url) return null

  return (
    <div className="absolute inset-0 animate-[ambient-fade-in_0.8s_ease-out_both] motion-reduce:animate-none">
      <img
        src={proxiedImage(url)}
        alt=""
        draggable={false}
        decoding="async"
        className="size-full scale-110 object-cover opacity-45 blur-3xl saturate-150 dark:opacity-75"
        onError={() => setIndex((current) => Math.min(current + 1, urls.length))}
      />
    </div>
  )
}

/**
 * YouTube-ambient-style halo behind the player stage: a blurred, enlarged
 * copy of the artwork (video mode) over a palette-gradient tint, masked so
 * it melts into the page background instead of ending in a hard rectangle.
 * A realtime clone of the playing frames isn't possible — the video is a
 * cross-origin YouTube iframe — so the thumbnail (a representative frame of
 * the same video) stands in, tinted by the palette extracted from it. The
 * palette layer is also the fallback when the thumbnail fails to load, and
 * the only layer in audio mode, keeping glow hues continuous across the
 * audio-only toggle. Purely decorative.
 */
export function AmbienceGlow({ palette, thumbnails, variant, playing, opacity }: AmbienceGlowProps) {
  const urls = glowThumbnailUrls(thumbnails)
  const stops = palette.stops
    .map((stop) => `color-mix(in srgb, ${stop} 88%, ${palette.base})`)
    .join(', ')

  return (
    <div
      aria-hidden="true"
      className="ambient-spill pointer-events-none absolute -inset-14 md:-inset-16 lg:-inset-18 z-0 transition-opacity duration-700 ease-out"
      style={{ opacity }}
    >
      {/* Nested single-axis masks: the vertical fade on the outer box and
          the horizontal fade on the inner one multiply, so the glow reaches
          alpha 0 at every edge (and doubly at the corners) — no reliance on
          mask-composite support. --ambient-spill in index.css must match
          the -inset-* distances above. */}
      <div className="ambient-mask-y absolute inset-0">
        <div className="ambient-mask-x absolute inset-0">
          <div className={cn('absolute inset-10', playing && 'animate-[ambient-breathe_10s_ease-in-out_infinite_alternate] will-change-transform motion-reduce:animate-none')}>
            <div
              className="absolute inset-0 scale-80 blur-3xl"
              style={{ background: `linear-gradient(0deg, ${stops})` }}
            />
            {variant === 'video' && urls.length > 0 && <AmbientThumbnail urls={urls} />}
          </div>
        </div>
      </div>
    </div>
  )
}
