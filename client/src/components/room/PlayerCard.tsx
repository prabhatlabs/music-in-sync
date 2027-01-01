import { Card } from '@/components/ui/card'
import { VideoSection } from '@/components/room/player/VideoSection'
import { TrackInfoSection } from '@/components/room/player/TrackInfoSection'
import { TransportControls } from '@/components/room/player/TransportControls'

export default function PlayerCard() {
  return (
    <Card className="room-card overflow-visible p-0 gap-3 md:gap-4">
      <VideoSection />
      <div className="relative z-10 space-y-3 p-3 pt-0 md:p-5 md:pt-0">
        <TrackInfoSection />
        <TransportControls />
      </div>
    </Card>
  )
}
