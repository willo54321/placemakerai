import type { Metadata } from 'next'
import FeatureHero from '@/components/marketing/FeatureHero'
import MoreFeatures from '@/components/marketing/MoreFeatures'
import Consultation from '@/components/marketing/Consultation'
import { featureBySlug } from '@/components/marketing/features'

const feature = featureBySlug('consultation')

export const metadata: Metadata = {
  title: `${feature.name} | PlaceMaker AI`,
  description: feature.lead,
}

export default function ConsultationPage() {
  return (
    <>
      <FeatureHero feature={feature} />
      <Consultation />
      <MoreFeatures current="consultation" />
    </>
  )
}
