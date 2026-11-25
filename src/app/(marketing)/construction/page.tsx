import type { Metadata } from 'next'
import FeatureHero from '@/components/marketing/FeatureHero'
import MoreFeatures from '@/components/marketing/MoreFeatures'
import Construction from '@/components/marketing/Construction'
import { featureBySlug } from '@/components/marketing/features'

const feature = featureBySlug('construction')

export const metadata: Metadata = {
  title: `${feature.name} | PlaceMaker AI`,
  description: feature.lead,
}

export default function ConstructionPage() {
  return (
    <>
      <FeatureHero feature={feature} />
      <Construction />
      <MoreFeatures current="construction" />
    </>
  )
}
