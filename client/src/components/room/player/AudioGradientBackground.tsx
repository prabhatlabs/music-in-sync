import type { CSSProperties } from 'react'
import type { ThemePalette } from '@/lib/imageColors'
import { cn } from '@/lib/utils'

interface AudioGradientBackgroundProps {
  palette: ThemePalette
  className?: string
}

/**
 * Animated, palette-driven gradient backdrop for the audio-only stage.
 * Three liquid color fields (one per dominant color) drift and blend into
 * each other, creating shifting color hotspots. Purely decorative.
 */
export function AudioGradientBackground({ palette, className }: AudioGradientBackgroundProps) {
  const style = {
    '--audio-stop-1': palette.stops[0],
    '--audio-stop-2': palette.stops[1],
    '--audio-stop-3': palette.stops[2],
    '--audio-stop-pos-1': palette.stopPositions[0],
    '--audio-stop-pos-2': palette.stopPositions[1],
    '--audio-stop-pos-3': palette.stopPositions[2],
    // Band strength follows dominance: vivid accents stay visible without
    // overpowering the main color.
    '--audio-band-opacity-1': Math.min(0.95, 0.3 + palette.shares[0]).toFixed(2),
    '--audio-band-opacity-2': Math.min(0.95, 0.3 + palette.shares[1]).toFixed(2),
    '--audio-band-opacity-3': Math.min(0.95, 0.3 + palette.shares[2]).toFixed(2),
  } as CSSProperties

  return (
    <div
      aria-hidden="true"
      className={cn(
        'audio-liquid-stage pointer-events-none absolute inset-0 overflow-hidden',
        className,
      )}
      style={style}
    >
      <div className="audio-gradient-base absolute inset-0" />
      <div className="audio-liquid audio-liquid-1" />
      <div className="audio-liquid audio-liquid-2" />
      <div className="audio-liquid audio-liquid-3" />
      <div className="audio-gradient-grain absolute inset-0" />
      <div className="audio-gradient-vignette absolute inset-0" />
    </div>
  )
}
