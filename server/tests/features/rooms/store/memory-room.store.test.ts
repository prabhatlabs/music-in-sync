import { describe, expect, test } from 'bun:test'
import { MemoryRoomStore } from '../../../../src/features/rooms/store/memory-room.store'
import { storedRoomFixture } from '../../../support/rooms'

describe('MemoryRoomStore', () => {
  test('saves, loads, exists, removes and clones', async () => {
    const store = new MemoryRoomStore()
    const room = storedRoomFixture({ code: 'MEMORY' })

    await store.save(room)
    expect(await store.exists('memory')).toBe(true)

    // Mutating the input after save must not change the stored copy.
    room.autoplay = false
    const loaded = await store.load('MEMORY')
    expect(loaded?.autoplay).toBe(true)
    expect(loaded?.pendingSeek?.expected).toBeInstanceOf(Set)
    expect(loaded?.pendingSeek?.expected.has('client-b')).toBe(true)

    await store.remove('MEMORY')
    expect(await store.exists('MEMORY')).toBe(false)
    expect(await store.load('MEMORY')).toBeNull()
  })
})
