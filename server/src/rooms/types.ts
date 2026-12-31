import type { ServerMessage } from '@music-in-sync/shared'

export type SendFn = (message: ServerMessage) => void

export interface SocketSession {
  roomCode: string | null
  clientId: string | null
  send: SendFn
  close: () => void
}
