import { Badge } from '@/components/ui/badge'
import { usePlayerStore } from '@/stores/playerStore'
import { useRoomStore } from '@/stores/roomStore'
import { PLAYER } from '@music-in-sync/shared'

export function SyncBadge({className}:{className?: string}) {
  const rtt = useRoomStore((s) => s.rtt)
  const drift = usePlayerStore((s) => s.drift)
  const inSync = drift < PLAYER.displayDriftThresholdS

  return (
    <Badge variant={inSync ? 'success' : 'secondary'} className={className}>
      {inSync ? 'In sync' : `Correcting ${drift.toFixed(1)}s`}
      {rtt > 0 ? ` · ${rtt}ms` : ''}
    </Badge>
  )
}
