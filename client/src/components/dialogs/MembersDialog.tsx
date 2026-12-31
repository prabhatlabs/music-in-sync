import { Button } from '@/components/ui/button'
import { DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { useRoomStore } from '@/stores/roomStore'
import { Crown, Users } from 'lucide-react'

export function MembersDialog({ id: _id }: { id: string }) {
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)
  const send = useRoomStore((s) => s.send)

  if (!room) return null

  const isHost = room.hostId === clientId
  const allowAll = room.controlMode === 'all'

  function removeMember(memberId: string, memberName: string) {
    if (!window.confirm(`Remove ${memberName} from the room?`)) return
    send({ type: 'member:remove', clientId: memberId })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Listening together ({room.members.length} / {room.maxMembers})</DialogTitle>
      </DialogHeader>

      <div className="space-y-3">
        {isHost &&
          <div className="rounded-md border p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">Allow all to control</p>
              <Switch
                checked={allowAll}
                disabled={!isHost}
                onCheckedChange={(checked) =>
                  send({ type: 'room:policy', controlMode: checked ? 'all' : 'host' })
                }
              />
            </div>
          </div>
        }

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
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {member.name}
              </span>
              {member.id === clientId && (
                <span className="text-xs text-muted-foreground">(you)</span>
              )}
              {isHost && !member.isHost && member.id !== clientId && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => removeMember(member.id, member.name)}
                >
                  Kick
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
