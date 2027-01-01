import HomeFeatures from '@/components/home/HomeFeatures'
import HomeFooter from '@/components/home/HomeFooter'
import HomeHero from '@/components/home/HomeHero'
import HomePreview from '@/components/home/HomePreview'
import HomeStart from '@/components/home/HomeStart'
import HowItWorks from '@/components/home/HowItWorks'

export function HomePage() {
  return (
    <main className="landing-page flex-1">
      <section className="landing-hero">
        <HomeHero />
        <HomePreview />
      </section>
      <HowItWorks />
      <HomeFeatures />
      <HomeStart />
      <HomeFooter />
    </main>
  )
}
