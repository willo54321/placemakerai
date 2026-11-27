'use client'

import { useQuery } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { ArrowLeft, Users, MapPin, Settings, LayoutDashboard, BarChart3, Globe, Eye, FileText, HelpCircle, Inbox, Mail, Route, HardHat, Code } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState, Suspense, use, useCallback } from 'react';
import dynamic from 'next/dynamic'
import { OverviewTab } from './overview'
import { SettingsTab } from './settings'
import { EmbedTab } from './embed'
import { AnalyticsTab } from './analytics'
import { EnquiriesTab } from './enquiries'
import { IssuesTab } from './issues'
import { StakeholdersTab } from './stakeholders'
import { MailingListTab } from './mailing'
import { HowToTab, type GuideStep } from './how-to'
import UserMenu from '@/components/UserMenu'
import { ProductTour, type TourStep } from '@/components/ProductTour'

// Per-tab tour copy; steps are assembled from the tabs the user can see.
const TOUR_COPY: Record<Tab, { title: string; body: string }> = {
  embed: {
    title: 'Put it on your website',
    body: 'Every piece you can drop into your own site — the map, the enquiry form, your feedback forms — each with the code to paste. Embedding is switched on here too.',
  },
  overview: {
    title: 'Overview & activity',
    body: 'Your at-a-glance summary. The activity feed shows every new piece of feedback the moment residents submit it — with links straight to each item.',
  },
  feedback: {
    title: 'Map feedback',
    body: 'The interactive map and the moderation queue. Comments from the public appear here first — approve them to publish them on the map.',
  },
  forms: {
    title: 'Feedback forms',
    body: 'Build custom survey forms, share their public link, and read responses as they come in.',
  },
  issues: {
    title: 'Construction issues',
    body: 'Reports of construction disruption — noise, traffic, damage — with photos, straight from residents. Reports are never shown publicly: triage each one here and mark it resolved with a note for the record.',
  },
  website: {
    title: 'Your website embed',
    body: 'Grab the embed code to put the consultation map on any website, and customise its colours and behaviour.',
  },
  tours: {
    title: 'Guided tours',
    body: 'Walk visitors through the proposals stop by stop: each stop flies the map to a view, tells part of the story, and can collect responses.',
  },
  analytics: {
    title: 'AI analytics',
    body: 'AI-powered analysis of all feedback: sentiment, themes, material planning considerations, and report-ready summaries.',
  },
  enquiries: {
    title: 'Enquiries',
    body: 'Public enquiries submitted through your embed, in one desk. Read each conversation, and mark them new, open or closed as you work through them.',
  },
  stakeholders: {
    title: 'Stakeholders',
    body: 'Your register of named contacts and organisations. Log every meeting, call and email to build the consultation audit trail — who you engaged, when, and what they said.',
  },
  mailing: {
    title: 'Mailing list',
    body: 'Everyone who opted in to project updates — from the signup form, enquiries and feedback forms. Compose and send update emails, with unsubscribe handled for you.',
  },
  settings: {
    title: 'Settings',
    body: 'Project details, location, and configuration live here.',
  },
  howto: {
    title: 'How to',
    body: 'Step-by-step guides for every common task — approving comments, building forms, embedding the map. If you’re ever stuck, start here. That’s the tour!',
  },
}

// Dynamic imports for components that use Google Maps to avoid SSR/chunk issues
const FeedbackTab = dynamic(() => import('./feedback').then(mod => ({ default: mod.FeedbackTab })), {
  ssr: false,
  loading: () => (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-3 border-green-600 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm text-slate-500">Loading feedback...</span>
      </div>
    </div>
  )
})

const EmbedSettingsTab = dynamic(() => import('./map').then(mod => ({ default: mod.EmbedSettingsTab })), {
  ssr: false,
  loading: () => (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-3 border-green-600 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm text-slate-500">Loading website settings...</span>
      </div>
    </div>
  )
})

const FormsTabWrapper = dynamic(() => import('./forms-wrapper').then(mod => ({ default: mod.FormsTabWrapper })), {
  ssr: false,
  loading: () => (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-3 border-green-600 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm text-slate-500">Loading forms...</span>
      </div>
    </div>
  )
})

const ToursTab = dynamic(() => import('./tours').then(mod => ({ default: mod.ToursTab })), {
  ssr: false,
  loading: () => (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-3 border-green-600 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm text-slate-500">Loading tours...</span>
      </div>
    </div>
  )
})

type Tab = 'overview' | 'feedback' | 'issues' | 'forms' | 'enquiries' | 'stakeholders' | 'mailing' | 'embed' | 'website' | 'tours' | 'analytics' | 'settings' | 'howto'

// Deep-link target passed alongside a tab switch (e.g. from the activity
// feed): jump straight to a specific pin or form response.
export type FocusItem =
  | { kind: 'pin'; id: string }
  | { kind: 'response'; formId: string; responseId: string }
  | { kind: 'enquiry'; id: string }
  | { kind: 'stakeholder'; id: string }

// Tab groups for organized navigation
type TabGroup = {
  id: string
  label: string
  tabs: Tab[]
}

const tabGroups: TabGroup[] = [
  { id: 'top', label: '', tabs: ['overview'] },
  { id: 'collect', label: 'Collect', tabs: ['feedback', 'issues', 'forms', 'enquiries', 'analytics'] },
  { id: 'engage', label: 'Engage', tabs: ['stakeholders', 'mailing'] },
  { id: 'publish', label: 'Publish', tabs: ['embed', 'website', 'tours'] },
  { id: 'configure', label: 'Configure', tabs: ['settings'] },
  { id: 'help', label: 'Help', tabs: ['howto'] },
]

const ALL_TABS = new Set<string>(tabGroups.flatMap(g => g.tabs))

export default function ProjectPage(props: { params: Promise<{ id: string }> }) {
  // useSearchParams needs a Suspense boundary
  return (
    <Suspense fallback={null}>
      <ProjectPageContent {...props} />
    </Suspense>
  )
}

function ProjectPageContent(props: { params: Promise<{ id: string }> }) {
  const params = use(props.params);
  const { data: session } = useSession()
  // ?tab=forms etc. opens a tab directly (e.g. returning from a form's results page)
  const requestedTab = useSearchParams().get('tab')
  const [activeTab, setActiveTab] = useState<Tab>(() => (requestedTab && ALL_TABS.has(requestedTab) ? requestedTab as Tab : 'overview'))
  const [focusItem, setFocusItem] = useState<FocusItem | null>(null)

  const navigateTo = (tab: Tab, focus?: FocusItem) => {
    setFocusItem(focus ?? null)
    setActiveTab(tab)
  }
  const clearFocus = useCallback(() => setFocusItem(null), [])

  // Product tour: shown when the user's flag is on and not yet dismissed
  // this session. "Don't show again" persists the opt-out. forceTour lets
  // the How To page replay it on demand.
  const [tourDismissed, setTourDismissed] = useState(false)
  const [forceTour, setForceTour] = useState(false)

  // Interactive guide walkthrough (started from the How To tab)
  const [guideSteps, setGuideSteps] = useState<GuideStep[] | null>(null)
  const [guideSubTab, setGuideSubTab] = useState<'map' | 'responses' | null>(null)
  const [guideFormsModal, setGuideFormsModal] = useState<boolean | null>(null)

  const applyGuideStep = (s: GuideStep) => {
    setActiveTab(s.tab as Tab)
    setGuideSubTab(s.subTab ?? null)
    setGuideFormsModal(s.formsModal ?? null)
  }

  const startGuide = (steps: GuideStep[]) => {
    setGuideSteps(steps)
    applyGuideStep(steps[0])
  }

  const endGuide = () => {
    setGuideSteps(null)
    setGuideSubTab(null)
    setGuideFormsModal(false)
    setActiveTab('howto')
  }
  const { data: tourStatus } = useQuery({
    queryKey: ['tour-status'],
    queryFn: () => fetch('/api/me/tour').then(r => r.json()),
  })

  const finishTour = (dontShowAgain: boolean) => {
    setTourDismissed(true)
    setForceTour(false)
    setActiveTab('overview')
    if (dontShowAgain) {
      fetch('/api/me/tour', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ showTour: false }),
      }).catch(() => {})
    }
  }

  const { data: project, isLoading, error } = useQuery({
    queryKey: ['project', params.id],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${params.id}`)
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Failed to fetch project')
      }
      return res.json()
    },
  })

  // User's role for this project (from API response)
  const userRole = project?._userRole as 'ADMIN' | 'CLIENT' | null
  const isAdmin = project?._isAdmin as boolean

  if (isLoading) {
    return (
      <div className="flex min-h-screen bg-slate-50">
        <div className="w-64 bg-white border-r border-slate-200 p-4">
          <div className="skeleton h-6 w-32 mb-6" />
          <div className="space-y-2">
            {[1, 2, 3, 4, 5, 6].map(i => (
              <div key={i} className="skeleton h-10 w-full rounded-lg" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-8">
          <div className="skeleton h-8 w-64 mb-4" />
          <div className="skeleton h-4 w-96" />
        </div>
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="flex min-h-screen bg-slate-50 items-center justify-center">
        <div className="card p-8 text-center max-w-md">
          <h2 className="text-lg font-semibold text-slate-900 mb-2">
            {error?.message === 'Forbidden' ? 'Access Denied' : 'Project not found'}
          </h2>
          <p className="text-slate-600 mb-4">
            {error?.message === 'Forbidden'
              ? "You don't have permission to access this project."
              : 'This project may have been deleted or you may not have access.'}
          </p>
          <Link href="/projects" className="btn-primary">
            <ArrowLeft size={18} aria-hidden="true" />
            Back to Projects
          </Link>
        </div>
      </div>
    )
  }

  // Calculate counts for different feedback types (issue reports are their own tab)
  const pinFeedbackCount = project.publicPins?.filter((p: any) => p.mode !== 'issues').length || 0
  const openIssueCount = project.publicPins?.filter((p: any) => p.mode === 'issues' && !p.resolved).length || 0
  const formResponseCount = project.feedbackForms?.reduce((sum: number, form: any) => sum + (form._count?.responses || form.responses?.length || 0), 0) || 0

  const allTabs = [
    {
      id: 'overview' as Tab,
      label: 'Overview',
      icon: LayoutDashboard,
      count: 0,
      adminOnly: false,
    },
    {
      id: 'feedback' as Tab,
      label: 'Map Feedback',
      icon: MapPin,
      count: pinFeedbackCount,
      adminOnly: false,
    },
    {
      id: 'issues' as Tab,
      label: 'Construction Issues',
      icon: HardHat,
      count: openIssueCount,
      adminOnly: false,
    },
    {
      id: 'forms' as Tab,
      label: 'Feedback Forms',
      icon: FileText,
      count: formResponseCount,
      adminOnly: true,
    },
    {
      id: 'enquiries' as Tab,
      label: 'Enquiries',
      icon: Inbox,
      count: 0,
      adminOnly: false,
    },
    {
      id: 'stakeholders' as Tab,
      label: 'Stakeholders',
      icon: Users,
      count: 0,
      adminOnly: false,
    },
    {
      id: 'mailing' as Tab,
      label: 'Mailing List',
      icon: Mail,
      count: 0,
      adminOnly: false,
    },
    {
      id: 'embed' as Tab,
      label: 'Embed',
      icon: Code,
      count: 0,
      adminOnly: false,
    },
    {
      id: 'website' as Tab,
      label: 'Website',
      icon: Globe,
      count: 0,
      adminOnly: true,
    },
    {
      id: 'tours' as Tab,
      label: 'Guided Tours',
      icon: Route,
      count: 0,
      adminOnly: true,
    },
    {
      id: 'analytics' as Tab,
      label: 'AI Analytics',
      icon: BarChart3,
      count: 0,
      adminOnly: false,
    },
    {
      id: 'settings' as Tab,
      label: 'Settings',
      icon: Settings,
      count: 0,
      adminOnly: true,
    },
    {
      id: 'howto' as Tab,
      label: 'How To',
      icon: HelpCircle,
      count: 0,
      adminOnly: false,
    },
  ]

  // Create a map for easy lookup
  const tabsMap = new Map(allTabs.map(tab => [tab.id, tab]))

  // Tour steps: a welcome card, then one step per tab this user can see
  const firstName = session?.user?.name?.split(' ')[0]
  const tourSteps: TourStep[] = [
    {
      target: null,
      title: firstName ? `Welcome to Placemaker, ${firstName}` : 'Welcome to Placemaker',
      body: `A 30-second tour of your ${project.name} dashboard. You can close it any time, or tick "don’t show again".`,
    },
    ...allTabs
      .filter(tab => isAdmin || !tab.adminOnly)
      .map(tab => ({
        target: `#${tab.id}-tab`,
        title: TOUR_COPY[tab.id].title,
        body: TOUR_COPY[tab.id].body,
      })),
  ]
  const showTour = forceTour || (Boolean(tourStatus?.showTour) && !tourDismissed)

  return (
    <div className="flex min-h-screen bg-slate-50">
      {showTour && !guideSteps && (
        <ProductTour
          steps={tourSteps}
          onFinish={finishTour}
          onStepChange={(i) => {
            // Show each feature as the tour narrates it (step 0 is the welcome card)
            const target = tourSteps[i]?.target
            if (target) setActiveTab(target.replace('#', '').replace('-tab', '') as Tab)
          }}
        />
      )}
      {guideSteps && (
        <ProductTour
          steps={guideSteps.map(s => ({ target: s.target, title: s.title, body: s.body }))}
          hideOptOut
          onFinish={endGuide}
          onStepChange={(i) => {
            const s = guideSteps[i]
            if (s) applyGuideStep(s)
          }}
        />
      )}
      {/* Skip link */}
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Left Sidebar Navigation */}
      <aside className="w-64 min-w-64 bg-brand-800 text-white flex flex-col sticky top-0 h-screen">
        {/* Project Header */}
        <div className="p-4 border-b border-white/10">
          <Link
            href="/projects"
            className="inline-flex items-center gap-2 text-sm text-white/70 hover:text-white transition-colors mb-3"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            All Projects
          </Link>
          <h1 className="font-semibold text-white truncate" title={project.name}>
            {project.name}
          </h1>
          {project.description && (
            <p className="text-sm text-white/70 mt-1 line-clamp-2">{project.description}</p>
          )}
          {/* Role indicator */}
          {userRole && (
            <div className="mt-2">
              <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-white/15 text-white">
                {isAdmin ? (
                  <>
                    <Users size={10} />
                    Admin
                  </>
                ) : (
                  <>
                    <Eye size={10} />
                    View Only
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 overflow-y-auto" aria-label="Project sections">
          {tabGroups.map((group, groupIndex) => {
            // Get visible tabs for this group
            const groupTabs = group.tabs
              .map(tabId => tabsMap.get(tabId))
              .filter((tab): tab is NonNullable<typeof tab> =>
                tab !== undefined && (isAdmin || !tab.adminOnly)
              )

            if (groupTabs.length === 0) return null

            return (
              <div key={group.id} className={groupIndex > 0 ? 'mt-6' : ''}>
                {group.label && (
                  <p className="px-3 mb-2 text-xs font-semibold text-white/60 uppercase tracking-wider">
                    {group.label}
                  </p>
                )}
                <ul className="space-y-1" role="tablist">
                  {groupTabs.map(tab => (
                    <li key={tab.id}>
                      <button
                        onClick={() => setActiveTab(tab.id)}
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        aria-controls={`${tab.id}-panel`}
                        id={`${tab.id}-tab`}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                          activeTab === tab.id
                            ? 'bg-white/15 text-white'
                            : 'text-white/85 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <tab.icon size={18} aria-hidden="true" />
                        <span className="flex-1 text-left">{tab.label}</span>
                        {tab.count > 0 && (
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full ${
                              activeTab === tab.id
                                ? 'bg-white text-brand-800'
                                : 'bg-white/15 text-white'
                            }`}
                            aria-label={`${tab.count} ${tab.label.toLowerCase()}`}
                          >
                            {tab.count}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </nav>

        {/* Footer with User Menu */}
        <div className="p-4 border-t border-white/10 space-y-3">
          <UserMenu />
          <div className="text-xs text-white/60 flex items-center justify-between">
            <span>Last updated: {new Date(project.updatedAt).toLocaleDateString()}</span>
            <span title={`Build ${process.env.NEXT_PUBLIC_COMMIT_SHA}`}>
              v{process.env.NEXT_PUBLIC_APP_VERSION} · {process.env.NEXT_PUBLIC_COMMIT_SHA}
            </span>
          </div>
        </div>
      </aside>

      {/* Main content area */}
      <main id="main-content" className="flex-1 overflow-auto">
        <div
          role="tabpanel"
          id={`${activeTab}-panel`}
          aria-labelledby={`${activeTab}-tab`}
          className="h-full"
        >
          {activeTab === 'overview' && (
            <div className="p-6">
              <OverviewTab project={project} onNavigate={navigateTo} />
            </div>
          )}
          {activeTab === 'feedback' && (
            <FeedbackTab
              projectId={params.id}
              project={project}
              focusPinId={focusItem?.kind === 'pin' ? focusItem.id : null}
              onFocusHandled={() => setFocusItem(null)}
              subTabOverride={guideSubTab}
            />
          )}
          {activeTab === 'issues' && (
            <div className="p-6">
              <IssuesTab projectId={params.id} project={project} isAdmin={Boolean(isAdmin)} />
            </div>
          )}
          {activeTab === 'forms' && (
            <FormsTabWrapper
              projectId={params.id}
              project={project}
              focusResponse={focusItem?.kind === 'response' ? focusItem : null}
              onFocusHandled={() => setFocusItem(null)}
              guideModalOpen={guideFormsModal}
              isAdmin={Boolean(isAdmin)}
            />
          )}
          {activeTab === 'embed' && (
            <EmbedTab projectId={params.id} project={project} isAdmin={Boolean(isAdmin)} />
          )}
          {activeTab === 'website' && (
            <div className="p-6">
              <EmbedSettingsTab projectId={params.id} project={project} />
            </div>
          )}
          {activeTab === 'tours' && (
            <div className="p-6">
              <ToursTab projectId={params.id} project={project} />
            </div>
          )}
          {activeTab === 'enquiries' && (
            <div className="p-6">
              <EnquiriesTab
                projectId={params.id}
                isAdmin={Boolean(isAdmin)}
                embedEnabled={Boolean(project.embedEnabled)}
                focusEnquiryId={focusItem?.kind === 'enquiry' ? focusItem.id : null}
                onFocusHandled={clearFocus}
                onOpenStakeholder={(id) => navigateTo('stakeholders', { kind: 'stakeholder', id })}
              />
            </div>
          )}
          {activeTab === 'stakeholders' && (
            <div className="p-6">
              <StakeholdersTab
                projectId={params.id}
                isAdmin={Boolean(isAdmin)}
                focusStakeholderId={focusItem?.kind === 'stakeholder' ? focusItem.id : null}
                onFocusHandled={clearFocus}
                onOpenEnquiry={(id) => navigateTo('enquiries', { kind: 'enquiry', id })}
              />
            </div>
          )}
          {activeTab === 'mailing' && (
            <div className="p-6">
              <MailingListTab projectId={params.id} isAdmin={Boolean(isAdmin)} embedEnabled={Boolean(project.embedEnabled)} />
            </div>
          )}
          {activeTab === 'analytics' && (
            <div className="p-6">
              <AnalyticsTab projectId={params.id} />
            </div>
          )}
          {activeTab === 'settings' && (
            <div className="p-6">
              <SettingsTab projectId={params.id} project={project} isAdmin={Boolean(isAdmin)} />
            </div>
          )}
          {activeTab === 'howto' && (
            <div className="p-6">
              <HowToTab
                isAdmin={Boolean(isAdmin)}
                isSuperAdmin={session?.user?.systemRole === 'SUPER_ADMIN'}
                onStartGuide={startGuide}
                onReplayTour={() => {
                  setTourDismissed(false)
                  setForceTour(true)
                  setActiveTab('overview')
                }}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
