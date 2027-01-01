import { ROOM } from '@music-in-sync/shared'
import type { StoredRoom } from '../../src/features/rooms/store/room.store'

export function storedRoomFixture(overrides: Partial<StoredRoom> = {}): StoredRoom {
  return {
    code: 'ABC123',
    hostId: 'host-1',
    playlist: [
      {
        id: 'song-1',
        videoId: 'dQw4w9WgXcQ',
        title: 'Song',
        artist: 'Artist',
        thumbnail: [
          {
            url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
            width: 320,
            height: 180,
            size: 'sm',
          },
        ],
        duration: '3:33',
        addedBy: 'Host',
      },
    ],
    playback: {
      songId: 'song-1',
      videoId: 'dQw4w9WgXcQ',
      isPlaying: true,
      position: 12.5,
      anchorServerTime: 1_700_000_000_000,
      updatedBy: 'host-1',
    },
    autoplay: true,
    loopQueue: false,
    maxMembers: ROOM.members.max,
    controlMode: 'all',
    pendingSeek: {
      anchorServerTime: 1_700_000_000_500,
      target: 42,
      resumePlaying: true,
      createdAt: 1_700_000_000_500,
      expected: new Set(['client-a', 'client-b']),
      arrived: new Set(['client-a']),
    },
    wasPlayingBeforeEmpty: false,
    emptySince: null,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  }
}
