import { Crown, Users } from 'lucide-react'
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useRoomStore } from '@/stores/roomStore'

export function MembersDialog({ id: _id }: { id: string }) {
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)

  if (!room) return null

  return (
    <>
      <DialogHeader>
        <DialogTitle>Listening together ({room.members.length})</DialogTitle>
        <DialogDescription>Everyone listening in this room.</DialogDescription>
      </DialogHeader>

      <ul className="space-y-1">
        {room.members.map((member) => (
          <li
            key={member.id}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50"
          >
            {member.isHost ? (
              <Crown className="size-4 text-primary" />
            ) : (
              <Users className="size-4 text-muted-foreground" />
            )}
            <span className="text-sm font-medium">{member.name}</span>
            {member.id === clientId && (
              <span className="text-xs text-muted-foreground">(you)</span>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}