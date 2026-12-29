import { useEffect } from 'react'
import { RoomLanding } from '@/components/RoomLanding'
import { RoomView } from '@/components/RoomView'
import { SyncController } from '@/components/SyncController'
import { Toaster } from '@/components/ui/sonner'
import { useRoomStore } from '@/stores/roomStore'

function codeFromPath(): string | null {
  const match = /^\/room\/([A-Za-z0-9]{4,8})\/?$/.exec(window.location.pathname)
  return match?.[1]?.toUpperCase() ?? null
}

export default function App() {
  const roomCode = useRoomStore((s) => s.roomCode)

  useEffect(() => {
    const syncFromUrl = () => {
      const code = codeFromPath()
      if (code) useRoomStore.getState().openRoom(code)
      else useRoomStore.getState().closeRoom()
    }
    syncFromUrl()
    window.addEventListener('popstate', syncFromUrl)
    return () => window.removeEventListener('popstate', syncFromUrl)
  }, [])

  return (
    <>
      <SyncController />
      {roomCode ? <RoomView /> : <RoomLanding />}
      <Toaster position="bottom-right" richColors />
    </>
  )
}
