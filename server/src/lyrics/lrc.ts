import type { LyricLine } from '@music-in-sync/shared'

const TIMESTAMP_AT_START = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/
const OFFSET_TAG = /^\s*\[offset:\s*([+-]?\d+)\s*\]\s*$/i
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g

function parseTimestamp(match: RegExpExecArray): number {
  const minutes = Number(match[1] ?? 0)
  const seconds = Number(match[2] ?? 0)
  const fraction = (match[3] ?? '').padEnd(3, '0')
  const milliseconds = fraction ? Number(fraction) : 0
  return (minutes * 60 + seconds) * 1000 + milliseconds
}

/**
 * Parse LRC text into timed, non-empty lines. LRC allows several timestamps on
 * one line, a global `[offset:ms]` adjustment (+ appears sooner), and metadata
 * tags that are not lyrics. Enhanced word tags are removed from line text.
 */
export function parseLrc(raw: string): LyricLine[] {
  const rawLines = raw.replace(/^\uFEFF/, '').split(/\r?\n/)

  let offsetMs = 0
  for (const line of rawLines) {
    const match = OFFSET_TAG.exec(line)
    if (match) {
      const parsed = Number(match[1])
      if (Number.isFinite(parsed)) offsetMs = parsed
    }
  }

  const lines: LyricLine[] = []
  const seen = new Set<string>()

  for (const original of rawLines) {
    let rest = original.trim()
    const timestamps: number[] = []

    for (;;) {
      const match = TIMESTAMP_AT_START.exec(rest)
      if (!match) break
      timestamps.push(parseTimestamp(match))
      rest = rest.slice(match[0].length)
    }

    if (timestamps.length === 0) continue

    const text = rest.replace(WORD_TAG, '').replace(/\s+/g, ' ').trim()
    if (!text) continue

    for (const timestamp of timestamps) {
      const timeMs = Math.max(0, timestamp - offsetMs)
      const key = `${timeMs}\u0000${text}`
      if (seen.has(key)) continue
      seen.add(key)
      lines.push({ timeMs, text })
    }
  }

  lines.sort((a, b) => a.timeMs - b.timeMs)
  return lines
}
