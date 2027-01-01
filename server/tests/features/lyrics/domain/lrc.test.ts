import { describe, expect, test } from 'bun:test'
import { parseLrc } from '../../../../src/features/lyrics/domain/lrc'

describe('parseLrc', () => {
  test('parses times, sorts lines, and handles multiple timestamps per line', () => {
    const lrc = [
      '[00:12.50]Second line',
      '[00:01.00][00:20.00]Chorus line',
      '[00:05.123]First line',
    ].join('\n')

    expect(parseLrc(lrc)).toEqual([
      { timeMs: 1000, text: 'Chorus line' },
      { timeMs: 5123, text: 'First line' },
      { timeMs: 12500, text: 'Second line' },
      { timeMs: 20000, text: 'Chorus line' },
    ])
  })

  test('ignores metadata, empty lines, and malformed timestamps', () => {
    const lrc = [
      '[ar:Artist]',
      '[ti:Title]',
      '[length:03:20]',
      '[00:00.00]',
      '[invalid]Not a timestamp',
      'plain text',
      '[00:02.00]Hello',
      '[00:02.00]Hello',
    ].join('\n')

    expect(parseLrc(lrc)).toEqual([{ timeMs: 2000, text: 'Hello' }])
  })

  test('applies offset in milliseconds and supports BOM/CRLF', () => {
    const lrc = '\uFEFF[offset:+500]\r\n[00:01.00]Early\r\n[00:02.500]Late\r\n'

    expect(parseLrc(lrc)).toEqual([
      { timeMs: 500, text: 'Early' },
      { timeMs: 2000, text: 'Late' },
    ])
  })

  test('clamps negative timestamps at zero', () => {
    const lrc = ['[offset:+500]', '[00:00.10]Start'].join('\n')

    expect(parseLrc(lrc)).toEqual([{ timeMs: 0, text: 'Start' }])
  })

  test('handles a negative offset', () => {
    const lrc = ['[offset:-250]', '[00:00.00]Start', '[00:01.00]Next'].join('\n')

    expect(parseLrc(lrc)).toEqual([
      { timeMs: 250, text: 'Start' },
      { timeMs: 1250, text: 'Next' },
    ])
  })

  test('strips enhanced word timestamps from line text', () => {
    const lrc = '[00:01.00]<00:01.00>Hello <00:01.50>world <00:02.00>again'

    expect(parseLrc(lrc)).toEqual([{ timeMs: 1000, text: 'Hello world again' }])
  })
})
