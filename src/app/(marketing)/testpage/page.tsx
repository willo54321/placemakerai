import type { Metadata } from 'next'
import Hero from '@/components/marketing/Hero'
import Logos from '@/components/marketing/Logos'
import Challenge from '@/components/marketing/Challenge'
import Pillars from '@/components/marketing/Pillars'
import Website from '@/components/marketing/Website'
import Compare from '@/components/marketing/Compare'
import Support from '@/components/marketing/Support'

// The marketing homepage — an overview with one demo per part of the platform;
// the detail lives on /consultation, /stakeholders and /construction.
export const metadata: Metadata = {
  title: 'PlaceMaker AI | Stakeholder engagement, consultation & construction comms',
  description:
    'PlaceMaker AI brings stakeholder management, public consultation and construction communications into one platform — with AI-assisted analysis you can check. A product of SEC Newgate UK.',
}

export default function MarketingHomePage() {
  return (
    <>
      <Hero />
      <Logos />
      <Challenge />
      <Pillars />
      <Website />
      <Compare />
      <Support />
    </>
  )
}
