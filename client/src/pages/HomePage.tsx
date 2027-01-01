import HomeFeatures from '@/components/home/HomeFeatures'
import HomeFooter from '@/components/home/HomeFooter'
import HomeHero from '@/components/home/HomeHero'
import HomePreview from '@/components/home/HomePreview'
import HomeStart from '@/components/home/HomeStart'
import HowItWorks from '@/components/home/HowItWorks'

export function HomePage() {
  return (
    <main className="flex-1 overflow-x-clip">
      <section className="relative isolate overflow-x-clip bg-[linear-gradient(to_right,color-mix(in_oklch,var(--foreground)_7%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_oklch,var(--foreground)_7%,transparent)_1px,transparent_1px)] bg-size-[44px_44px] bg-position-[center_top]">
        <HomeHero />
        <HomePreview />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-linear-to-b from-transparent to-background" />
      </section>
      <HowItWorks />
      <HomeFeatures />
      <HomeStart />
      <HomeFooter />
    </main>
  )
}
