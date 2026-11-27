import { MessagesSquare, Users, HardHat, type LucideIcon } from 'lucide-react'

// The three parts of the platform. The homepage gives each a one-demo summary;
// each has its own page with the full detail.
export type Feature = {
  slug: 'consultation' | 'stakeholders' | 'construction'
  name: string
  icon: LucideIcon
  /** Headings are two-tone: title, then titleMute in a muted colour. */
  title: string
  titleMute: string
  lead: string
  points: string[]
  cta: string
}

export const FEATURES: Feature[] = [
  {
    slug: 'consultation',
    name: 'Consultation',
    icon: MessagesSquare,
    title: 'Help people understand your plans',
    titleMute: '— and understand their views.',
    lead: 'People need to understand a proposal before they can give useful feedback. PlaceMaker AI gives you several ways to explain your plans and collect what residents think.',
    points: [
      'Interactive maps, guided tours, surveys and enquiry forms',
      'Every response collected in one place',
      'AI-assisted themes, checked against the original responses',
    ],
    cta: 'Explore consultation',
  },
  {
    slug: 'stakeholders',
    name: 'Stakeholders',
    icon: Users,
    title: 'Keep the history',
    titleMute: 'behind each relationship.',
    lead: 'Engagement doesn’t begin and end with a public consultation. PlaceMaker AI keeps contacts and conversations — with councillors, community organisations, residents, businesses and statutory bodies — in one shared stakeholder system.',
    points: [
      'One stakeholder database, mapped by influence and interest',
      'Every email and reply logged against the contact',
      'An AI meeting brief before every conversation, ready as a PDF',
    ],
    cta: 'Explore stakeholder management',
  },
  {
    slug: 'construction',
    name: 'Construction',
    icon: HardHat,
    title: 'Keep neighbours informed',
    titleMute: 'once work starts.',
    lead: 'Planning permission is a milestone, not the end of contact with the community. When neighbours have questions about noise, dust, traffic or access, how a team responds affects local relationships — and the developer’s reputation — long after the work is finished.',
    points: [
      'Residents report issues on a map, with photographs',
      'Reports go privately to the project team and site managers',
      'Each issue tracked through to resolution',
    ],
    cta: 'Explore construction communications',
  },
]

export const featureBySlug = (slug: Feature['slug']) => FEATURES.find(f => f.slug === slug)!
