export function normalizePlainLyrics(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const text = value.replace(/\r\n?/g, '\n').trim()
  return text.length > 0 ? text : null
}

/** Share of letters in `text` written in the Latin script (0–1). */
export function latinLetterRatio(text: string): number {
  const letters = text.match(/\p{L}/gu) ?? []
  if (letters.length === 0) return 0
  const latin = text.match(/\p{Script=Latin}/gu) ?? []
  return Math.min(1, latin.length / letters.length)
}

/** Whether most letters in the lyrics use English/Latin characters. */
export function isLatinLyrics(text: string | null | undefined): boolean {
  return !!text && latinLetterRatio(text) >= 0.5
}
