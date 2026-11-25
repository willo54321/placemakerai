import type { Metadata } from 'next'
import FeatureHero from '@/components/marketing/FeatureHero'
import MoreFeatures from '@/components/marketing/MoreFeatures'
import Stakeholders from '@/components/marketing/Stakeholders'
import { featureBySlug } from '@/components/marketing/features'

const feature = featureBySlug('stakeholders')

export const metadata: Metadata = {
  title: `${feature.name} | PlaceMaker AI`,
  description: feature.lead,
}

export default function StakeholdersPage() {
  return (
    <>
      <FeatureHero feature={feature} />
      <Stakeholders />
      <MoreFeatures current="stakeholders" />
    </>
  )
}
