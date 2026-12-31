import { Card } from '@/components/ui/card'
import { VideoSection } from '@/components/room/player/VideoSection'
import { TrackInfoSection } from '@/components/room/player/TrackInfoSection'
import { TransportControls } from '@/components/room/player/TransportControls'

interface PlayerCardProps {
  onAddClick: () => void
}

export default function PlayerCard({ onAddClick }: PlayerCardProps) {
  return (
    <Card className="overflow-visible p-0">
      <VideoSection onAddClick={onAddClick} />
      <div className="relative z-10 space-y-2 p-4 pt-0">
        <TrackInfoSection />
        <TransportControls />
      </div>
    </Card>
  )
}
