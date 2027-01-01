import { cn } from '@/lib/utils'
import type { LyricLine } from '@music-in-sync/shared'

export type LyricsAlign = 'center' | 'start'
export type LyricsVariant = 'card' | 'stage'

export type LyricsScrollerLine = {
  text: string
  timeMs?: number
}

/** Shared lyric chrome. Change sizes or spacing here and every surface updates. */
export const lyricsStyles = {
  scroller:
    'lyrics-mask-y lyrics-scroll-pad flex h-full w-full scrollbar-none flex-col overflow-y-auto px-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
  line: 'relative block w-fit max-w-full rounded-md break-keep px-2 py-1 text-base leading-7 will-change-[transform,opacity] motion-reduce:transition-none motion-reduce:will-change-auto',
  activeSize: 'text-xl md:text-2xl lg:text-3xl xl:text-5xl',
  idleSize: 'text-base md:text-lg lg:text-xl xl:text-2xl',
  emptyLine: 'h-7 py-0',
  interactive:
    'outline-none hover:bg-background/50 focus-visible:ring-2 focus-visible:ring-ring/50',
  transition: 'opacity 280ms ease, transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
} as const

export function lyricsAlignClass(align: LyricsAlign): string {
  return align === 'start' ? 'items-start' : 'items-center'
}

export function lyricsLineAlignClass(align: LyricsAlign): string {
  return align === 'start' ? 'origin-left text-left' : 'origin-center text-center'
}

export function lyricsLineSizeClass(active: boolean): string {
  return active ? lyricsStyles.activeSize : lyricsStyles.idleSize
}

export function splitPlainLyrics(text: string): LyricsScrollerLine[] {
  return text.replace(/\r\n/g, '\n').split('\n').map((line) => ({ text: line }))
}

export function toSyncedScrollerLines(lines: LyricLine[]): LyricsScrollerLine[] {
  return lines.map((line) => ({ text: line.text, timeMs: line.timeMs }))
}

export function lyricsLineClassName({
  align,
  active,
  empty = false,
  interactive = false,
}: {
  align: LyricsAlign
  active: boolean
  empty?: boolean
  interactive?: boolean
}): string {
  return cn(
    lyricsStyles.line,
    lyricsLineAlignClass(align),
    lyricsLineSizeClass(active),
    empty && lyricsStyles.emptyLine,
    interactive && lyricsStyles.interactive,
  )
}
