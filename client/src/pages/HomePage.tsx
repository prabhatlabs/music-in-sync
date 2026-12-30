import CreateRoomCard from '@/components/home/CreateRoomCard'
import HomeHero from '@/components/home/HomeHero'
import JoinRoomCard from '@/components/home/JoinRoomCard'
import NameCard from '@/components/home/NameCard'

export function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-4 py-10">
      <HomeHero />
      <NameCard />
      <CreateRoomCard />
      <JoinRoomCard />
    </main>
  )
}
