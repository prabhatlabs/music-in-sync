import type { ThemePalette } from '@/lib/imageColors'

interface AmbienceGlowProps {
  palette: ThemePalette
  /** Aurora drift runs only while the room is actually playing. */
  playing: boolean
  /** 0–1 multiplier on the whole glow (1 playing, ~0.55 paused, ~0.25 locked). */
  opacity: number
}

function auroraBand(color: string, base: string): string {
  const core = `color-mix(in srgb, ${color} 78%, ${base})`
  return [
    'radial-gradient(closest-side,',
    `${core} 0%,`,
    `color-mix(in srgb, ${core} 62%, transparent) 22%,`,
    `color-mix(in srgb, ${core} 28%, transparent) 48%,`,
    `color-mix(in srgb, ${core} 10%, transparent) 68%,`,
    'transparent 86%)',
  ].join(' ')
}

/**
 * Palette aurora behind the player stage, shared by video and audio modes.
 * Masked so it melts into the page background instead of ending in a hard
 * rectangle. Purely decorative.
 */
export function AmbienceGlow({ palette, playing, opacity }: AmbienceGlowProps) {
  return (
    <div
      aria-hidden="true"
      className="ambient-spill pointer-events-none absolute -inset-20 md:-inset-28 lg:-inset-36 z-0 transition-opacity duration-700 ease-out"
      style={{ opacity }}
    >
      {/* Nested single-axis masks: the vertical fade on the outer box and
          the horizontal fade on the inner one multiply, so the glow reaches
          alpha 0 at every edge (and doubly at the corners) — no reliance on
          mask-composite support. --ambient-spill in index.css must match
          the -inset-* distances above. */}
      <div className="ambient-mask-y absolute inset-0">
        <div className="ambient-mask-x absolute inset-0">
          <div
            className="ambient-aurora absolute inset-0"
            data-playing={playing ? 'true' : 'false'}
          >
            <div
              className="ambient-aurora-wash absolute inset-[8%]"
              style={{
                background: `radial-gradient(ellipse at 50% 45%, color-mix(in srgb, ${palette.stops[0]} 42%, transparent) 0%, color-mix(in srgb, ${palette.stops[1]} 22%, transparent) 38%, transparent 74%)`,
              }}
            />
            {palette.stops.map((stop, index) => (
              <div
                key={`${stop}-${index}`}
                className={`ambient-aurora-band ambient-aurora-${index + 1}`}
                style={{ background: auroraBand(stop, palette.base) }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
