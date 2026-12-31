export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  return `${minutes}:${String(secs).padStart(2, '0')}`
}

/** Parse a formatted duration such as "3:45" or "1:02:03" into seconds. */
export function parseFormattedDuration(value: string | null | undefined): number | null {
  if (!value) return null
  const parts = value.trim().split(':')
  if (parts.length < 2 || parts.length > 3) return null

  let total = 0
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null
    total = total * 60 + Number(part)
  }
  return total > 0 ? total : null
}
