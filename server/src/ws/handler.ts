import { upgradeWebSocket } from '@hono/bun'
import type { WSContext } from 'hono/ws'
import type { RoomManager } from '../rooms/RoomManager'
import type { SocketSession } from '../rooms/types'

export function registerWebSocket(app: any, rooms: RoomManager): void {
  // WSContext is recreated for each event by @hono/bun, so key on the stable raw socket.
  const sessions = new WeakMap<object, SocketSession>()

  function socketKey(ws: WSContext): object {
    return (ws.raw as object | undefined) ?? ws
  }

  app.get(
    '/ws',
    upgradeWebSocket(() => ({
      onOpen(_event, ws) {
        const session: SocketSession = {
          roomCode: null,
          clientId: null,
          send: (message) => ws.send(JSON.stringify(message)),
          close: () => ws.close(),
        }
        sessions.set(socketKey(ws), session)
      },
      onMessage(event, ws) {
        const session = sessions.get(socketKey(ws))
        if (!session || typeof event.data !== 'string') return
        void rooms.handleMessage(session, event.data)
      },
      onClose(_event, ws) {
        const key = socketKey(ws)
        const session = sessions.get(key)
        if (session) {
          void rooms.leaveSession(session).catch((error) => {
            console.error('[ws] leave failed', error)
          })
        }
        sessions.delete(key)
      },
    })),
  )
}
