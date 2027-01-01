import { DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { MembersList } from '@/components/room/MembersList'
import { useRoomStore } from '@/stores/roomStore'

export function MembersDialog({ id: _id }: { id: string }) {
  const room = useRoomStore((s) => s.room)

  if (!room) return null

  return (
    <>
      <DialogHeader>
        <DialogTitle>Listening together ({room.members.length} / {room.maxMembers})</DialogTitle>
      </DialogHeader>
      <MembersList />
    </>
  )
}
