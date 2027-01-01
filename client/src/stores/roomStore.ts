import type {
  ClientMessage,
  RoomCreateOptions,
  RoomState,
  ServerMessage,
} from '@music-in-sync/shared'
import { CONNECTION, ROOM, isValidRoomCode, normalizeRoomCode } from '@music-in-sync/shared'
import { toast } from 'sonner'
import { create } from 'zustand'
import { createRoom as createRoomRequest } from '@/lib/api'

const CLIENT_ID_KEY = 'music-in-sync:client-id'
const NAME_KEY = 'music-in-sync:name'

type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'disconnected'

interface RoomStore {
  clientId: string
  name: string
  roomCode: string | null
  status: ConnectionStatus
  room: RoomState | null
  clockOffset: number
  rtt: number
  /** Bumped when the server unicasts sync:correct at this client, so the
   *  next sync applies the anchor forced (targeted fix for this tab only). */
  forceSyncNonce: number
  /** Bumped by the manual force-sync button in the header, so the next sync
   *  applies the anchor forced for this tab immediately (bypassing settle). */
  manualForceSyncNonce: number
  creatingRoom: boolean
  terminalError: string | null
  clearTerminalError: () => void
  setName: (name: string) => void
  createRoom: (options?: RoomCreateOptions) => Promise<string | null>
  openRoom: (code: string) => void
  closeRoom: () => void
  /** Manual force-sync: refresh the clock estimate now (immediate ping) and
   *  bump manualForceSyncNonce so SyncController re-applies the anchor forced. */
  requestForceSync: () => void
  send: (message: ClientMessage) => void
}

function getClientId(): string {
  let id = sessionStorage.getItem(CLIENT_ID_KEY)
  if (!id) {
    id = crypto.randomUUID()
    sessionStorage.setItem(CLIENT_ID_KEY, id)
  }
  return id
}

function getSavedName(): string {
  return localStorage.getItem(NAME_KEY) ?? ''
}

let socket: WebSocket | null = null
let pingTimer: ReturnType<typeof setInterval> | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let targetCode: string | null = null
let retryCount = 0
let pendingCreateOptions: RoomCreateOptions | null = null

function clearTimers(): void {
  if (pingTimer) clearInterval(pingTimer)
  if (reconnectTimer) clearTimeout(reconnectTimer)
  pingTimer = null
  reconnectTimer = null
}

function teardownSocket(): void {
  if (socket) {
    const old = socket
    socket = null
    old.onopen = null
    old.onmessage = null
    old.onclose = null
    old.onerror = null
    if (old.readyState === WebSocket.OPEN || old.readyState === WebSocket.CONNECTING) {
      old.close()
    }
  }
}

function handleServerMessage(message: ServerMessage): void {
  const store = useRoomStore.getState()
  switch (message.type) {
    case 'room:state':
      pendingCreateOptions = null
      useRoomStore.setState({
        room: message.room,
        status: 'connected',
        clockOffset: message.room.serverTime - Date.now(),
        terminalError: null,
      })
      break
    case 'sync:tick':
      if (store.room) {
        useRoomStore.setState({
          room: { ...store.room, playback: message.playback, serverTime: message.serverTime },
        })
      }
      break
    case 'sync:correct':
      if (store.room) {
        useRoomStore.setState({
          room: { ...store.room, playback: message.playback, serverTime: message.serverTime },
          forceSyncNonce: useRoomStore.getState().forceSyncNonce + 1,
        })
      }
      break
    case 'pong': {
      const rtt = Date.now() - message.clientTime
      const measuredOffset = message.serverTime + rtt / 2 - Date.now()
      const clockOffset =
        useRoomStore.getState().rtt === 0
          ? measuredOffset
          : useRoomStore.getState().clockOffset * 0.7 + measuredOffset * 0.3
      useRoomStore.setState({ rtt, clockOffset })
      break
    }
    case 'join:rejected':
    case 'room:removed': {
      targetCode = null
      retryCount = 0
      pendingCreateOptions = null
      clearTimers()
      teardownSocket()
      useRoomStore.setState({
        roomCode: null,
        room: null,
        status: 'idle',
        clockOffset: 0,
        rtt: 0,
        terminalError: message.message,
      })
      toast.error(message.message)
      break
    }
    case 'error':
      toast.error(message.message)
      break
  }
}

function sendPing(ws: WebSocket): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'ping', clientTime: Date.now() } satisfies ClientMessage))
  }
}

function connect(code: string): void {
  teardownSocket()
  clearTimers()
  useRoomStore.setState({ status: 'connecting' })

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = new WebSocket(`${protocol}//${window.location.host}/ws`)
  socket = ws

  ws.onopen = () => {
    if (targetCode !== code) {
      ws.close()
      return
    }
    retryCount = 0
    const { clientId, name } = useRoomStore.getState()
    ws.send(
      JSON.stringify({
        type: 'join',
        roomCode: code,
        clientId,
        name,
        ...(pendingCreateOptions ? { create: pendingCreateOptions } : {}),
      } satisfies ClientMessage),
    )
    useRoomStore.setState({ status: 'connected' })
    pingTimer = setInterval(() => sendPing(ws), CONNECTION.pingIntervalMs)
  }

  ws.onmessage = (event) => {
    if (typeof event.data !== 'string') return
    try {
      handleServerMessage(JSON.parse(event.data) as ServerMessage)
    } catch {
      console.warn('[room] could not parse server message')
    }
  }

  ws.onclose = () => {
    if (targetCode !== code) return
    clearTimers()
    useRoomStore.setState({ status: 'disconnected' })
    const delay = Math.min(
      CONNECTION.reconnectMinDelayMs * 2 ** retryCount,
      CONNECTION.reconnectMaxDelayMs,
    )
    retryCount++
    reconnectTimer = setTimeout(() => {
      if (targetCode === code) connect(code)
    }, delay)
  }

  ws.onerror = () => {
    ws.close()
  }
}

export const useRoomStore = create<RoomStore>((set, get) => ({
  clientId: getClientId(),
  name: getSavedName(),
  roomCode: null,
  status: 'idle',
  room: null,
  clockOffset: 0,
  rtt: 0,
  forceSyncNonce: 0,
  manualForceSyncNonce: 0,
  creatingRoom: false,
  terminalError: null,

  setName: (name) => {
    const trimmed = name.trim().slice(0, ROOM.name.maxLength)
    localStorage.setItem(NAME_KEY, trimmed)
    set({ name: trimmed })
    if (socket?.readyState === WebSocket.OPEN && targetCode) {
      socket.send(
        JSON.stringify({
          type: 'join',
          roomCode: targetCode,
          clientId: get().clientId,
          name: trimmed,
        } satisfies ClientMessage),
      )
    }
  },

  createRoom: async (options) => {
    if (get().creatingRoom) return null
    set({ creatingRoom: true, terminalError: null })
    try {
      pendingCreateOptions = options ?? null
      const code = await createRoomRequest()
      get().openRoom(code)
      return code
    } catch (error) {
      pendingCreateOptions = null
      toast.error(error instanceof Error ? error.message : 'Could not create a room.')
      return null
    } finally {
      set({ creatingRoom: false })
    }
  },

  openRoom: (code) => {
    const normalized = normalizeRoomCode(code)
    if (!isValidRoomCode(normalized)) return
    if (targetCode === normalized && (socket !== null || reconnectTimer !== null)) return
    targetCode = normalized
    retryCount = 0
    set({ roomCode: normalized, room: null, status: 'connecting', terminalError: null })
    connect(normalized)
  },

  closeRoom: () => {
    targetCode = null
    retryCount = 0
    pendingCreateOptions = null
    clearTimers()
    teardownSocket()
    set({ roomCode: null, room: null, status: 'idle', clockOffset: 0, rtt: 0, terminalError: null })
  },

  clearTerminalError: () => set({ terminalError: null }),

  requestForceSync: () => {
    if (socket) sendPing(socket)
    set((s) => ({ manualForceSyncNonce: s.manualForceSyncNonce + 1 }))
  },

  send: (message) => {
    if (socket?.readyState !== WebSocket.OPEN) {
      toast.error('Not connected to the room yet.')
      return
    }
    socket.send(JSON.stringify(message))
  },
}))
