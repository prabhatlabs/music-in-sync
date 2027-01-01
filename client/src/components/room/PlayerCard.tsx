import { Card } from '@/components/ui/card'
import { VideoSection } from '@/components/room/player/VideoSection'
import { TrackInfoSection } from '@/components/room/player/TrackInfoSection'
import { TransportControls } from '@/components/room/player/TransportControls'

export default function PlayerCard() {
  return (
    <Card className="overflow-visible p-0 gap-2 md:gap-4">
      <VideoSection />
      <div className="relative z-10 space-y-2 p-2 md:p-4 pt-0 md:pt-0">
        <TrackInfoSection />
        <TransportControls />
      </div>
    </Card>
  )
}
