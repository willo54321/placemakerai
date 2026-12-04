'use client'

import { useMemo, useState } from 'react'
import { MapPin, Globe, Clock, CheckCircle, ArrowRight, MessageCircle, FileText, BarChart3, Mail, ChevronDown, AlertTriangle, HardHat } from 'lucide-react'
import { clusterResponses } from '@/lib/campaign-detection'
import { issueCategoryLabel } from '@/lib/issues'

// Copies below this count are treated as coincidence, not a campaign.
const CAMPAIGN_ALERT_MIN_COPIES = 3

type Tab = 'overview' | 'feedback' | 'forms' | 'enquiries' | 'website' | 'analytics' | 'settings' | 'issues'

type FocusItem =
  | { kind: 'pin'; id: string }
  | { kind: 'response'; formId: string; responseId: string }
  | { kind: 'enquiry'; id: string }
  | { kind: 'issue'; id: string }

interface OverviewTabProps {
  project: any
  onNavigate: (tab: Tab, focus?: FocusItem) => void
}

export function OverviewTab({ project, onNavigate }: OverviewTabProps) {
  // Activity feed shows the newest few and expands on demand.
  const [visibleActivity, setVisibleActivity] = useState(5)
  const mapMarkerCount = project.mapMarkers?.length || 0
  // Issue reports are their own workflow — keep them out of the feedback numbers.
  const feedbackPins = (project.publicPins || []).filter((p: any) => p.mode !== 'issues')
  const issuePins = (project.publicPins || []).filter((p: any) => p.mode === 'issues')
  const publicPinCount = feedbackPins.length
  const formCount = project.feedbackForms?.length || 0
  const formResponseCount = (project.feedbackForms || []).reduce(
    (sum: number, form: any) => sum + (form._count?.responses || form.responses?.length || 0),
    0
  )

  // Calculate pending items
  const pendingPins = feedbackPins.filter((p: any) => !p.approved)
  const pendingComments = pendingPins.length
  // "Review N pending" has to land on the moderation list. Navigating to the
  // tab alone opens its default sub-tab, which is the map editor; focusing a
  // pin is what switches to Responses.
  const reviewPending = () =>
    pendingPins.length > 0
      ? onNavigate('feedback', { kind: 'pin', id: pendingPins[0].id })
      : onNavigate('feedback')
  const openIssues = issuePins.filter((p: any) => !p.resolved).length

  // Unified activity feed: pins, issue reports, form responses, and enquiries, newest first.
  type ActivityItem = {
    id: string
    kind: 'pin' | 'issue' | 'form' | 'enquiry'
    date: string
    title: string
    detail: string
    // Chip label for an item still needing attention. Issue reports are never
    // moderated, so theirs reads open/resolved, not 'awaiting review'.
    status?: string
    target: Tab
    targetLabel: string
    focus?: FocusItem
  }

  const activity: ActivityItem[] = [
    ...feedbackPins.map((pin: any): ActivityItem => ({
      id: `pin-${pin.id}`,
      kind: 'pin',
      date: pin.createdAt,
      title: pin.name ? `Map comment from ${pin.name}` : 'Anonymous map comment',
      detail: pin.comment,
      status: pin.approved ? undefined : 'awaiting review',
      target: 'feedback',
      targetLabel: 'Review',
      focus: { kind: 'pin', id: pin.id },
    })),
    ...issuePins.map((pin: any): ActivityItem => ({
      id: `pin-${pin.id}`,
      kind: 'issue',
      date: pin.createdAt,
      title: `${issueCategoryLabel(pin.category)} issue from ${pin.name || 'a resident'}`,
      detail: pin.comment,
      status: pin.resolved ? undefined : 'open',
      target: 'issues',
      targetLabel: 'Review',
      focus: { kind: 'issue', id: pin.id },
    })),
    ...(project.feedbackForms || []).flatMap((form: any) =>
      (form.responses || []).map((response: any): ActivityItem => {
        const data = (response.data || {}) as Record<string, unknown>
        const respondent = data.name || data.Name || data.fullName || data.full_name
        return {
          id: `form-${response.id}`,
          kind: 'form',
          date: response.submittedAt,
          title: respondent ? `Form response from ${respondent}` : 'Form response',
          detail: form.name,
          target: 'forms',
          targetLabel: 'View',
          focus: { kind: 'response', formId: form.id, responseId: response.id },
        }
      })
    ),
    ...(project.enquiries || []).map((enquiry: any): ActivityItem => ({
      id: `enq-${enquiry.id}`,
      kind: 'enquiry',
      date: enquiry.createdAt,
      title: `Enquiry from ${enquiry.submitterName}`,
      detail: enquiry.subject,
      target: 'enquiries',
      targetLabel: 'View',
      focus: { kind: 'enquiry', id: enquiry.id },
    })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 50)

  // Duplicate-submission alert: cluster all response texts in code (no AI
  // call) so an organised campaign is flagged the moment the copies arrive,
  // not only after the next analysis run.
  const publicPins = project.publicPins
  const feedbackForms = project.feedbackForms
  const duplicateAlert = useMemo(() => {
    const clusterable = [
      ...((publicPins as Array<{ id: string; comment?: string }>) || [])
        .filter(pin => pin.comment)
        .map(pin => ({ id: `pin-${pin.id}`, content: pin.comment! })),
      ...((feedbackForms as Array<{ id: string; responses?: Array<{ id: string; data?: Record<string, unknown> }> }>) || []).flatMap(
        form =>
          (form.responses || []).map(response => ({
            id: `form-${response.id}`,
            content: Object.values(response.data || {})
              .filter((value): value is string => typeof value === 'string' && value.length > 10)
              .join('. '),
          }))
      ),
    ].filter(item => item.content)

    const groups = clusterResponses(clusterable).filter(
      cluster => cluster.memberIds.length >= CAMPAIGN_ALERT_MIN_COPIES
    )
    if (groups.length === 0) return null

    return {
      copies: groups.reduce((sum, cluster) => sum + cluster.memberIds.length, 0),
      groups: groups.length,
      largest: Math.max(...groups.map(cluster => cluster.memberIds.length)),
      allExact: groups.every(cluster => cluster.exact),
    }
  }, [publicPins, feedbackForms])

  const ACTIVITY_ICON = {
    pin: { icon: MessageCircle, bg: 'bg-purple-50', color: 'text-purple-600' },
    issue: { icon: HardHat, bg: 'bg-orange-50', color: 'text-orange-600' },
    form: { icon: FileText, bg: 'bg-blue-50', color: 'text-blue-600' },
    enquiry: { icon: Mail, bg: 'bg-slate-100', color: 'text-slate-600' },
  } as const

  const metrics = [
    {
      label: 'Map Comments',
      value: publicPinCount,
      icon: MessageCircle,
      color: 'bg-purple-500',
      bgColor: 'bg-purple-50',
      textColor: 'text-purple-700',
      onClick: () => onNavigate('feedback'),
    },
    {
      label: 'Awaiting Review',
      value: pendingComments,
      icon: Clock,
      color: 'bg-amber-500',
      bgColor: 'bg-amber-50',
      textColor: 'text-amber-700',
      onClick: reviewPending,
    },
    {
      label: 'Forms',
      value: formCount,
      icon: FileText,
      color: 'bg-slate-500',
      bgColor: 'bg-slate-50',
      textColor: 'text-slate-700',
      onClick: () => onNavigate('forms'),
    },
    {
      label: 'Form Responses',
      value: formResponseCount,
      icon: FileText,
      color: 'bg-blue-500',
      bgColor: 'bg-blue-50',
      textColor: 'text-blue-700',
      onClick: () => onNavigate('forms'),
    },
    ...(project.issuesEnabled || issuePins.length > 0
      ? [{
          label: 'Open Issues',
          value: openIssues,
          icon: HardHat,
          color: 'bg-orange-500',
          bgColor: 'bg-orange-50',
          textColor: 'text-orange-700',
          onClick: () => onNavigate('issues'),
        }]
      : []),
  ]

  return (
    <div className="space-y-6">
      {/* Header: with a client logo, the logo sits beside the project name */}
      {project.logoUrl ? (
        <div className="flex items-center gap-5 rounded-xl border border-slate-200 bg-white px-5 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={project.logoUrl} alt="Client logo" className="h-9 max-w-[160px] shrink-0 object-contain" />
          <div className="w-px self-stretch bg-slate-200" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-slate-900">{project.name}</h2>
            {project.description && (
              <p className="mt-0.5 truncate text-sm text-slate-500">{project.description}</p>
            )}
          </div>
        </div>
      ) : (
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Project Overview</h2>
        </div>
      )}

      {/* Status Banner */}
      <div className={`rounded-xl p-4 flex items-center justify-between ${
        project.embedEnabled ? 'bg-green-50 border border-green-200' : 'bg-amber-50 border border-amber-200'
      }`}>
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
            project.embedEnabled ? 'bg-green-100' : 'bg-amber-100'
          }`}>
            <Globe size={20} className={project.embedEnabled ? 'text-green-600' : 'text-amber-600'} />
          </div>
          <div>
            <p className={`font-medium ${project.embedEnabled ? 'text-green-900' : 'text-amber-900'}`}>
              {project.embedEnabled ? 'Public Embedding Enabled' : 'Public Embedding Disabled'}
            </p>
            <p className={`text-sm ${project.embedEnabled ? 'text-green-700' : 'text-amber-700'}`}>
              {project.embedEnabled
                ? 'Your consultation map is live and collecting feedback'
                : 'Enable embedding to start collecting public feedback'}
            </p>
          </div>
        </div>
        <button
          onClick={() => onNavigate('website')}
          className={`text-sm font-medium flex items-center gap-1 ${
            project.embedEnabled ? 'text-green-700 hover:text-green-800' : 'text-amber-700 hover:text-amber-800'
          }`}
        >
          {project.embedEnabled ? 'View Embed Settings' : 'Enable Now'}
          <ArrowRight size={16} />
        </button>
      </div>

      {/* Duplicate-submission alert */}
      {duplicateAlert && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
          <div className="w-10 h-10 bg-amber-100 rounded-lg flex items-center justify-center shrink-0">
            <AlertTriangle size={20} className="text-amber-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-amber-900">
              Alert — {duplicateAlert.copies}{' '}
              {duplicateAlert.allExact ? 'identical' : 'near-identical'} submissions detected
            </p>
            <p className="text-sm text-amber-700 mt-0.5">
              {duplicateAlert.groups === 1
                ? `All copies of one template — likely an organised campaign.`
                : `${duplicateAlert.groups} template groups, the largest with ${duplicateAlert.largest} copies — likely organised campaigns.`}{' '}
              Run AI analysis to characterise what the template argues.
            </p>
          </div>
          <button
            onClick={() => onNavigate('analytics')}
            className="text-sm font-medium text-amber-700 hover:text-amber-800 flex items-center gap-1 shrink-0 mt-1"
          >
            Review <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {metrics.map((metric) => {
          const Icon = metric.icon
          return (
            <button
              key={metric.label}
              onClick={metric.onClick}
              className="bg-white rounded-xl border border-slate-200 p-4 hover:border-slate-300 hover:shadow-sm transition-all text-left group"
            >
              <div className="flex items-center justify-between mb-3">
                <div className={`w-10 h-10 rounded-lg ${metric.bgColor} flex items-center justify-center`}>
                  <Icon size={20} className={metric.textColor} />
                </div>
                <ArrowRight size={16} className="text-slate-300 group-hover:text-slate-400 transition-colors" />
              </div>
              <p className="text-2xl font-bold text-slate-900">{metric.value}</p>
              <p className="text-sm text-slate-600">{metric.label}</p>
            </button>
          )
        })}
      </div>

      {/* Activity Feed */}
      <div className="bg-white rounded-xl border border-slate-200" data-tour="activity-feed">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-medium text-slate-900">Activity</h3>
          {pendingComments > 0 && (
            <button
              onClick={reviewPending}
              className="text-sm text-amber-600 hover:text-amber-700 flex items-center gap-1 font-medium"
            >
              <Clock size={14} />
              {pendingComments} awaiting review <ArrowRight size={14} />
            </button>
          )}
        </div>
        {activity.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {activity.slice(0, visibleActivity).map((item) => {
              const style = ACTIVITY_ICON[item.kind]
              const Icon = style.icon
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.target, item.focus)}
                  className="w-full px-4 py-3 flex items-start gap-3 text-left hover:bg-slate-50 transition-colors group"
                >
                  <div className={`w-8 h-8 rounded-lg ${style.bg} flex items-center justify-center shrink-0 mt-0.5`}>
                    <Icon size={15} className={style.color} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-slate-800">{item.title}</span>
                      {item.status && (
                        <span className="text-xs font-medium px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 flex items-center gap-1">
                          <Clock size={10} />
                          {item.status}
                        </span>
                      )}
                      <span className="text-xs text-slate-400">
                        {new Date(item.date).toLocaleDateString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 line-clamp-2 break-words">{item.detail}</p>
                  </div>
                  <span className="text-xs text-brand-600 group-hover:text-brand-700 flex items-center gap-1 shrink-0 mt-1">
                    {item.targetLabel} <ArrowRight size={12} />
                  </span>
                </button>
              )
            })}
            {activity.length > visibleActivity && (
              <button
                onClick={() => setVisibleActivity(count => count + 15)}
                className="w-full px-4 py-2.5 text-sm text-brand-600 hover:text-brand-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 font-medium"
              >
                <ChevronDown size={14} />
                View more ({activity.length - visibleActivity} more)
              </button>
            )}
          </div>
        ) : (
          <div className="px-4 py-8 text-center">
            <MessageCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-500">No feedback yet</p>
            {!project.embedEnabled && (
              <button
                onClick={() => onNavigate('website')}
                className="mt-2 text-sm text-brand-600 hover:text-brand-700"
              >
                Enable embedding to collect feedback
              </button>
            )}
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h3 className="font-medium text-slate-900 mb-3">Quick Actions</h3>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate('feedback')}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm font-medium text-slate-700 transition-colors"
          >
            Add Map Marker
          </button>
          <button
            onClick={() => onNavigate('forms')}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm font-medium text-slate-700 transition-colors"
          >
            Create Feedback Form
          </button>
          <button
            onClick={() => onNavigate('analytics')}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm font-medium text-slate-700 transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <BarChart3 size={14} />
              View AI Analytics
            </span>
          </button>
          {pendingComments > 0 && (
            <button
              onClick={reviewPending}
              className="px-4 py-2 bg-amber-100 hover:bg-amber-200 rounded-lg text-sm font-medium text-amber-700 transition-colors"
            >
              Review {pendingComments} Pending Comment{pendingComments > 1 ? 's' : ''}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
