import type { Thumbnail } from '@music-in-sync/shared'
import { useEffect, useMemo, useState } from 'react'
import { useTheme } from '@/components/theme-provider'
import { proxiedImage } from '@/lib/images'

export type ThemeName = 'light' | 'dark'

export interface ThemePalette {
  /** Tinted background used for vignettes and edge shading. */
  base: string
  /** Theme-adapted dominant colors for ambience and audio-mode glow. */
  stops: [string, string, string]
  /** Gradient positions proportional to each color's dominance share. */
  stopPositions: [string, string, string]
  /** Normalized dominance share (0–1) of each stop, in stop order. */
  shares: [number, number, number]
  /** Bright accent used for glows and artwork shadows. */
  glow: string
  /** Readable foreground tint matching the palette. */
  foreground: string
}

export interface ImageColorSet {
  /** The three dominant colors extracted from the artwork (theme-independent). */
  dominant: [string, string, string]
  light: ThemePalette
  dark: ThemePalette
}

interface Hsl {
  h: number
  s: number
  l: number
}

interface PixelSample {
  r: number
  g: number
  b: number
  weight: number
}

interface Centroid {
  r: number
  g: number
  b: number
}

interface WeightedCentroid extends Centroid {
  weight: number
}

/** Longest edge of the downscaled sampling canvas. */
const SAMPLE_SIZE = 256
const COLOR_COUNT = 3
const KMEANS_ITERATIONS = 10
const MAX_CACHE_ENTRIES = 64
/** Clusters below this share are detail (text/stars), not dominant colors. */
const MIN_CLUSTER_SHARE = 0.07
/** Vivid accent clusters are significant from this share up (e.g. magenta bars). */
const MIN_ACCENT_SHARE = 0.03
const ACCENT_MIN_SATURATION = 0.5

/**
 * Default palette (no artwork / extraction failure): the theme card color
 * family — three card-derived tints so the animated bands stay visible.
 */
const FALLBACK_DOMINANT: [string, string, string] = [
  'var(--card)',
  'color-mix(in srgb, var(--card) 86%, var(--foreground) 14%)',
  'color-mix(in srgb, var(--card) 70%, var(--foreground) 30%)',
]

const FALLBACK_DARK: ThemePalette = {
  base: 'var(--card)',
  stops: [
    'color-mix(in srgb, var(--card) 72%, var(--foreground) 28%)',
    'color-mix(in srgb, var(--card) 58%, var(--foreground) 42%)',
    'color-mix(in srgb, var(--card) 44%, var(--foreground) 56%)',
  ],
  stopPositions: ['17%', '50%', '83%'],
  shares: [0.34, 0.33, 0.33],
  glow: 'color-mix(in srgb, var(--card) 58%, var(--foreground) 42%)',
  foreground: 'hsl(350, 30%, 94%)',
}

const FALLBACK_LIGHT: ThemePalette = {
  base: 'var(--card)',
  stops: [
    'color-mix(in srgb, var(--card) 78%, var(--foreground) 22%)',
    'color-mix(in srgb, var(--card) 64%, var(--foreground) 36%)',
    'color-mix(in srgb, var(--card) 50%, var(--foreground) 50%)',
  ],
  stopPositions: ['17%', '50%', '83%'],
  shares: [0.34, 0.33, 0.33],
  glow: 'color-mix(in srgb, var(--card) 64%, var(--foreground) 36%)',
  foreground: 'hsl(350, 45%, 22%)',
}

const FALLBACK_COLOR_SET: ImageColorSet = {
  dominant: FALLBACK_DOMINANT,
  light: FALLBACK_LIGHT,
  dark: FALLBACK_DARK,
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function cssHsl(h: number, s: number, l: number): string {
  const hue = Math.round(((h % 360) + 360) % 360)
  const sat = Math.round(clamp(s, 0, 1) * 100)
  const light = Math.round(clamp(l, 0, 1) * 100)
  return `hsl(${hue}, ${sat}%, ${light}%)`
}

function rgbToHsl(r: number, g: number, b: number): Hsl {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const delta = max - min
  if (delta === 0) return { h: 0, s: 0, l }
  const s = delta / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === rn) h = ((gn - bn) / delta) % 6
  else if (max === gn) h = (bn - rn) / delta + 2
  else h = (rn - gn) / delta + 4
  h *= 60
  if (h < 0) h += 360
  return { h, s, l }
}

function squaredDistance(a: Centroid, b: Centroid): number {
  const dr = a.r - b.r
  const dg = a.g - b.g
  const db = a.b - b.b
  return dr * dr + dg * dg + db * db
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not load image'))
    image.src = src
  })
}

function pickSeeds(samples: PixelSample[]): Centroid[] {
  // Seed from the most populous color bin, not the weighted mean (which is a
  // muddy average for multi-modal artwork like black + magenta + white).
  let first = samples[0]
  for (const sample of samples) {
    if (sample.weight > first.weight) first = sample
  }

  const seeds: Centroid[] = [{ r: first.r, g: first.g, b: first.b }]
  while (seeds.length < COLOR_COUNT) {
    let bestSample = samples[0]
    let bestScore = -1
    for (const sample of samples) {
      let nearest = Infinity
      for (const seed of seeds) {
        nearest = Math.min(nearest, squaredDistance(sample, seed))
      }
      const score = nearest * sample.weight
      if (score > bestScore) {
        bestScore = score
        bestSample = sample
      }
    }
    seeds.push({ r: bestSample.r, g: bestSample.g, b: bestSample.b })
  }
  return seeds
}

function clusterColors(samples: PixelSample[]): WeightedCentroid[] {
  let centroids = pickSeeds(samples)

  for (let iteration = 0; iteration < KMEANS_ITERATIONS; iteration++) {
    const sums = centroids.map(() => ({ r: 0, g: 0, b: 0, weight: 0 }))
    for (const sample of samples) {
      let best = 0
      let bestDistance = Infinity
      for (let i = 0; i < centroids.length; i++) {
        const distance = squaredDistance(sample, centroids[i])
        if (distance < bestDistance) {
          bestDistance = distance
          best = i
        }
      }
      const sum = sums[best]
      sum.r += sample.r * sample.weight
      sum.g += sample.g * sample.weight
      sum.b += sample.b * sample.weight
      sum.weight += sample.weight
    }

    let moved = false
    centroids = centroids.map((centroid, index) => {
      const sum = sums[index]
      if (sum.weight === 0) return centroid
      const next = {
        r: sum.r / sum.weight,
        g: sum.g / sum.weight,
        b: sum.b / sum.weight,
      }
      if (squaredDistance(next, centroid) > 0.5) moved = true
      return next
    })
    if (!moved && iteration > 0) break
  }

  const weights = centroids.map(() => 0)
  for (const sample of samples) {
    let best = 0
    let bestDistance = Infinity
    for (let i = 0; i < centroids.length; i++) {
      const distance = squaredDistance(sample, centroids[i])
      if (distance < bestDistance) {
        bestDistance = distance
        best = i
      }
    }
    weights[best] += sample.weight
  }

  return centroids
    .map((centroid, index) => ({ ...centroid, weight: weights[index] }))
    .filter((centroid) => centroid.weight > 0)
    .sort((a, b) => b.weight - a.weight)
}

function mergeSimilar(centroids: WeightedCentroid[]): WeightedCentroid[] {
  const accepted: WeightedCentroid[] = []
  for (const centroid of centroids) {
    // Squared distance threshold (~18 RGB units) avoids duplicate clusters.
    if (accepted.every((other) => squaredDistance(other, centroid) > 18 * 18)) {
      accepted.push(centroid)
    }
  }
  return accepted
}

function expandColors(colors: Hsl[]): Hsl[] {
  if (colors.length === 0) {
    return [0.25, 0.5, 0.75].map((l) => ({ h: 0, s: 0, l }))
  }
  if (colors.length === 1) {
    // Single-cluster artwork: spread variants widely (away from the nearest
    // extreme) so the three bands stay distinguishable instead of collapsing
    // into near-identical shades.
    const source = colors[0]
    const direction = source.l > 0.5 ? -1 : 1
    return [
      source,
      {
        h: source.h + 12,
        s: source.s,
        l: clamp(source.l + direction * 0.2, 0.08, 0.92),
      },
      {
        h: source.h - 14,
        s: source.s,
        l: clamp(source.l + direction * 0.38, 0.08, 0.92),
      },
    ]
  }
  const expanded = [...colors.slice(0, COLOR_COUNT)]
  // Synthesize variants from the most saturated colors first.
  const sources = [...colors].sort((a, b) => b.s - a.s)
  let index = 0
  while (expanded.length < COLOR_COUNT) {
    const source = sources[index % sources.length]
    const direction = index % 2 === 0 ? 1 : -1
    expanded.push({
      h: source.h + direction * (14 + index * 5),
      s: source.s * 0.9,
      l: clamp(source.l + direction * 0.08, 0.08, 0.92),
    })
    index++
  }
  return expanded
}

async function sampleColors(imageUrl: string): Promise<{ colors: Hsl[]; weights: number[] }> {
  const image = await loadImage(proxiedImage(imageUrl))
  const canvas = document.createElement('canvas')
  canvas.width = SAMPLE_SIZE
  canvas.height = SAMPLE_SIZE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { colors: [], weights: [] }

  // Area-averaged downscale at a moderate size, preserving aspect ratio.
  // (Nearest-neighbor sampling at a large stride would miss thin features
  // like waveform bars entirely, collapsing extraction to one color.)
  const naturalWidth = image.naturalWidth || SAMPLE_SIZE
  const naturalHeight = image.naturalHeight || SAMPLE_SIZE
  const scale = Math.min(1, SAMPLE_SIZE / Math.max(naturalWidth, naturalHeight))
  const width = Math.max(1, Math.round(naturalWidth * scale))
  const height = Math.max(1, Math.round(naturalHeight * scale))
  canvas.width = width
  canvas.height = height
  ctx.drawImage(image, 0, 0, width, height)
  const { data } = ctx.getImageData(0, 0, width, height)

  // Histogram in 4-bit/channel bins: near-identical pixels consolidate into
  // weighted bins so fringe/anti-alias pixels can't drag centroids around.
  // No strict dark/white exclusion: every opaque pixel is a candidate.
  interface Bin {
    r: number
    g: number
    b: number
    weight: number
    count: number
  }
  const bins = new Map<number, Bin>()
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255
    if (alpha < 0.5) continue
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const { s } = rgbToHsl(r, g, b)
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bin = bins.get(key) ?? { r: 0, g: 0, b: 0, weight: 0, count: 0 }
    bin.r += r
    bin.g += g
    bin.b += b
    bin.weight += 1 + s * 1.5
    bin.count += 1
    bins.set(key, bin)
  }

  const samples: PixelSample[] = [...bins.values()].map((bin) => ({
    r: bin.r / bin.count,
    g: bin.g / bin.count,
    b: bin.b / bin.count,
    weight: bin.weight,
  }))
  if (samples.length === 0) return { colors: [], weights: [] }

  const centroids = mergeSimilar(clusterColors(samples))
  const totalWeight = centroids.reduce((sum, centroid) => sum + centroid.weight, 0)
  // Drop detail-sized clusters (text, stars, highlights) below the share
  // threshold when real dominant colors remain — but keep small vivid accent
  // clusters (e.g. magenta waveform bars covering only a few percent).
  const significant =
    totalWeight > 0
      ? centroids.filter((centroid) => {
          const share = centroid.weight / totalWeight
          if (share >= MIN_CLUSTER_SHARE) return true
          if (share < MIN_ACCENT_SHARE) return false
          return rgbToHsl(centroid.r, centroid.g, centroid.b).s >= ACCENT_MIN_SATURATION
        })
      : []
  const kept = (significant.length > 0 ? significant : centroids).slice(0, COLOR_COUNT)
  const colors = kept.map((centroid) => rgbToHsl(centroid.r, centroid.g, centroid.b))

  let weights = kept.map((centroid) => centroid.weight)
  const expanded = expandColors(colors)
  while (weights.length < expanded.length) {
    const average = weights.reduce((sum, weight) => sum + weight, 0) / Math.max(1, weights.length)
    weights.push(average)
  }
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0) || 1
  weights = weights.map((weight) => weight / weightTotal)

  return { colors: expanded, weights }
}

function themeStop(color: Hsl, mode: ThemeName): string {
  const neutral = color.s < 0.12
  if (mode === 'dark') {
    // Lift near-black artwork and pull near-white highlights down so the
    // halo stays visible on a dark page without turning neon.
    return cssHsl(
      color.h,
      neutral ? color.s : clamp(color.s * 1.08, 0.28, 0.92),
      clamp(color.l, 0.34, 0.58),
    )
  }
  // Soften and lift the same hues so the halo reads as a wash on a light
  // page instead of a muddy stain from the raw artwork colors.
  return cssHsl(
    color.h,
    neutral ? color.s : clamp(color.s * 0.7, 0.16, 0.68),
    clamp(Math.max(color.l, 0.62), 0.62, 0.8),
  )
}

function buildPalette(dominant: Hsl[], weights: number[], mode: ThemeName): ThemePalette {
  const colors = expandColors(dominant)
  const primary = colors[0]
  const primaryNeutral = primary.s < 0.12

  const stops = colors.map((color) => themeStop(color, mode)) as ThemePalette['stops']
  const glow = themeStop(primary, mode)

  // Position each stop at the center of its dominance share so a color that
  // covers 65% of the artwork occupies 65% of the gradient, not a third.
  const shares =
    weights.length === colors.length && weights.every((weight) => weight > 0)
      ? weights
      : colors.map(() => 1 / colors.length)
  const shareTotal = shares.reduce((sum, share) => sum + share, 0) || 1
  const normalizedShares = shares.map((share) => share / shareTotal)
  let cursor = 0
  const stopPositions = normalizedShares.map((normalized) => {
    const center = Math.round((cursor + normalized / 2) * 100)
    cursor += normalized
    return `${clamp(center, 0, 100)}%`
  }) as ThemePalette['stopPositions']
  const paletteShares = normalizedShares as ThemePalette['shares']

  if (mode === 'dark') {
    return {
      base: cssHsl(
        primary.h,
        primaryNeutral ? primary.s : clamp(primary.s * 0.45, 0.22, 0.5),
        0.085,
      ),
      stops,
      stopPositions,
      shares: paletteShares,
      glow,
      foreground: cssHsl(primary.h, primaryNeutral ? primary.s : 0.35, 0.94),
    }
  }

  return {
    base: cssHsl(
      primary.h,
      primaryNeutral ? primary.s : clamp(primary.s * 0.55, 0.3, 0.6),
      0.96,
    ),
    stops,
    stopPositions,
    shares: paletteShares,
    glow,
    foreground: cssHsl(primary.h, primaryNeutral ? primary.s : 0.45, 0.2),
  }
}

async function computeImageColorSet(imageUrl: string): Promise<ImageColorSet> {
  const { colors, weights } = await sampleColors(imageUrl)
  if (colors.length !== COLOR_COUNT) return FALLBACK_COLOR_SET
  return {
    dominant: colors.map((color) => cssHsl(color.h, color.s, color.l)) as ImageColorSet['dominant'],
    light: buildPalette(colors, weights, 'light'),
    dark: buildPalette(colors, weights, 'dark'),
  }
}

const paletteCache = new Map<string, Promise<ImageColorSet>>()

function loadImageColorSet(imageUrl: string): Promise<ImageColorSet> {
  const cached = paletteCache.get(imageUrl)
  if (cached) return cached

  const pending = computeImageColorSet(imageUrl)
  paletteCache.set(imageUrl, pending)
  if (paletteCache.size > MAX_CACHE_ENTRIES) {
    const oldest = paletteCache.keys().next().value
    if (oldest !== undefined && oldest !== imageUrl) paletteCache.delete(oldest)
  }
  pending.catch(() => {
    if (paletteCache.get(imageUrl) === pending) paletteCache.delete(imageUrl)
  })
  return pending
}

/**
 * Extracts a theme-aware color set from an image (or tries several candidate
 * URLs in order). Resolves to a built-in fallback palette on failure, so it
 * never rejects.
 */
export async function extractImageColorSet(
  imageUrl: string | readonly string[] | null | undefined,
): Promise<ImageColorSet> {
  const candidates = typeof imageUrl === 'string' ? [imageUrl] : (imageUrl ?? [])
  for (const url of candidates) {
    if (!url) continue
    try {
      return await loadImageColorSet(url)
    } catch {
      // Try the next candidate, then fall back.
    }
  }
  console.warn('[imageColors] extraction failed for all candidates, using bg-card fallback')
  return FALLBACK_COLOR_SET
}

function orderedThumbnailUrls(thumbnails: Thumbnail[] | null | undefined): string[] {
  if (!thumbnails?.length) return []
  const ordered = [
    ...thumbnails.filter((thumbnail) => thumbnail.size === 'lg'),
    ...thumbnails.filter((thumbnail) => thumbnail.size === 'sm'),
  ]
  const urls: string[] = []
  for (const thumbnail of ordered) {
    if (thumbnail.url && !urls.includes(thumbnail.url)) urls.push(thumbnail.url)
  }
  return urls
}

function useResolvedTheme(): ThemeName {
  const { theme } = useTheme()
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  )

  useEffect(() => {
    if (theme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [theme])

  if (theme === 'dark') return 'dark'
  if (theme === 'light') return 'light'
  return systemDark ? 'dark' : 'light'
}

/**
 * React hook returning the active theme's palette for a song's thumbnails.
 * Falls back to the default palette while loading or when no artwork exists.
 */
export function useImagePalette(thumbnails: Thumbnail[] | null | undefined): ThemePalette {
  const urls = useMemo(() => orderedThumbnailUrls(thumbnails), [thumbnails])
  const key = urls.join('\n')
  const [state, setState] = useState<{ key: string; colors: ImageColorSet }>(() => ({
    key: '',
    colors: FALLBACK_COLOR_SET,
  }))

  useEffect(() => {
    if (!key) return
    let cancelled = false
    extractImageColorSet(key.split('\n')).then((colors) => {
      if (!cancelled) setState({ key, colors })
    })
    return () => {
      cancelled = true
    }
  }, [key])

  const theme = useResolvedTheme()
  const colors = state.key === key ? state.colors : FALLBACK_COLOR_SET
  return colors[theme]
}
