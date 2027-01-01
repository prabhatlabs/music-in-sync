import type { RoomStore, StoreKind, StoredRoom } from './room.store'

/** In-process fallback store used when Redis is not configured or unreachable. */
export class MemoryRoomStore implements RoomStore {
  readonly kind: StoreKind = 'memory'
  private readonly rooms = new Map<string, StoredRoom>()

  async load(code: string): Promise<StoredRoom | null> {
    const room = this.rooms.get(code.toUpperCase())
    return room ? structuredClone(room) : null
  }

  async save(room: StoredRoom): Promise<void> {
    this.rooms.set(room.code.toUpperCase(), structuredClone(room))
  }

  async remove(code: string): Promise<void> {
    this.rooms.delete(code.toUpperCase())
  }

  async exists(code: string): Promise<boolean> {
    return this.rooms.has(code.toUpperCase())
  }
}
