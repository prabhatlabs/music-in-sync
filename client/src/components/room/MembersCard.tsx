import { Crown } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { useRoomStore } from '@/stores/roomStore'

export default function MembersCard() {
  const room = useRoomStore((s) => s.room)
  const clientId = useRoomStore((s) => s.clientId)

  if (!room) return null

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">In this room({room.members.length}):</span>
        {room.members.map((member) => (
          <Badge key={member.id} variant="outline" className="gap-1">
            {member.isHost && <Crown className="size-4 text-primary" />}
            {member.name}
            {member.id === clientId ? ' (you)' : ''}
          </Badge>
        ))}
      </div>
      <Separator />
      <p className="text-xs text-muted-foreground">
        Room state lives in server memory only — no accounts, no database, no saved sessions.
      </p>
    </Card>
  )
}
