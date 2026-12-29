import { useEffect } from 'react'
import { useParams } from 'react-router'
import { NotFoundPage } from './NotFoundPage'
import { RoomView } from '@/components/room/RoomView'
import { SyncController } from '@/components/room/SyncController'
import { useRoomStore } from '@/stores/roomStore'

export function RoomPage() {
  const { code } = useParams()
  const normalized = (code ?? '').trim().toUpperCase()
  const valid = /^[A-Z0-9]{4,8}$/.test(normalized)

  useEffect(() => {
    if (!valid) return
    useRoomStore.getState().openRoom(normalized)
    return () => {
      useRoomStore.getState().closeRoom()
    }
  }, [normalized, valid])

  if (!valid) return <NotFoundPage />

  return (
    <>
      <SyncController />
      <RoomView />
    </>
  )
}
