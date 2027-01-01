import { LandingEyebrow } from '@/components/home/LandingEyebrow'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { MembersList } from '@/components/room/MembersList'
import { useRoomStore } from '@/stores/roomStore'
import { Users } from 'lucide-react'

export function MembersPanel() {
  const room = useRoomStore((s) => s.room)
  if (!room) return null

  return (
    <Card className="flex max-h-[30dvh] flex-col overflow-hidden rounded-[1.25rem] py-3 shadow-[0_18px_40px_color-mix(in_oklch,var(--foreground)_6%,transparent)]">
      <CardHeader className="shrink-0 space-y-0 pr-3">
        <LandingEyebrow>In the room</LandingEyebrow>
        <div className="mt-2 flex items-center gap-2">
          <Users className="size-5 text-primary" />
          <CardTitle className="font-heading tracking-tight">Members</CardTitle>
          <Badge variant="secondary">
            {room.members.length} / {room.maxMembers}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="min-h-0 flex-1 overflow-y-auto px-3">
        <MembersList />
      </CardContent>
    </Card>
  )
}
