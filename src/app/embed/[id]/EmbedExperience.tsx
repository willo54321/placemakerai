'use client'

import { useEffect, useMemo, useState } from 'react'
import { useJsApiLoader } from '@react-google-maps/api'
import { MessageCircle, ThumbsUp, ThumbsDown, X, Send, MapPin, ChevronLeft, ChevronRight, Lightbulb, Pentagon, CheckCircle, AlertCircle, Layers, HardHat, Camera, Volume2, Wind, Car, Home, ShieldAlert, Clock, MoreHorizontal } from 'lucide-react'
import dynamic from 'next/dynamic'
import { MapKey } from './MapKey'
import { ISSUE_CATEGORY_LABELS } from '@/lib/issues'

const EmbedMap = dynamic(() => import('./EmbedMap'), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex items-center justify-center bg-gray-100">
      <div className="text-gray-500">Loading map...</div>
    </div>
  )
})

// Must exactly match the loader options in EmbedMap.tsx — same id, key,
// version, and libraries — so this call starts the (single) script download
// immediately, in parallel with the project API fetch, instead of EmbedMap
// starting it only after the project data arrives. Saves ~2-3s on first paint.
const MAPS_PRELOAD_LIBRARIES: ("drawing" | "geometry" | "places")[] = ['drawing', 'geometry']

function MapsScriptPreloader() {
  useJsApiLoader({
    id: 'google-map-script-embed',
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '',
    version: '3.64', // DrawingManager was removed from the Maps JS API in 3.65
    libraries: MAPS_PRELOAD_LIBRARIES,
  })
  return null
}

// GeoJSON geometry types
interface GeoJSONGeometry {
  type: 'LineString' | 'Polygon'
  coordinates: number[][] | number[][][]
}

interface PublicPin {
  id: string
  shapeType: 'pin' | 'line' | 'polygon'
  latitude: number | null
  longitude: number | null
  geometry: GeoJSONGeometry | null
  category: string
  comment: string
  votes: number
  createdAt: string
  // Issue-reporter embed only
  photoUrl?: string | null
  resolved?: boolean
  resolvedNotes?: string | null
}

interface Overlay {
  id: string
  name: string
  imageUrl: string
  bounds: [[number, number], [number, number]]
  opacity: number
  rotation: number
  /** Key swatch for a plan layer; null for a plain image. */
  color?: string | null
}

interface Zone {
  id: string
  name: string
  status: string
  blurb: string
  color: string
  strokeColor?: string | null
  geometry: GeoJSONGeometry | null
  geometries?: GeoJSONGeometry[]
  fillOpacity?: number | null
  strokeWidth?: number | null
  lineStyle?: 'solid' | 'dashed' | 'dotted'
  kind?: 'polygon' | 'line' | 'point'
  icon?: string | null
  iconImage?: string | null
  iconScale?: number | null
}

interface ProjectData {
  id: string
  name: string
  description: string | null
  latitude: number | null
  longitude: number | null
  mapZoom: number | null
  allowPins: boolean
  allowDrawing: boolean
  overlays: Overlay[]
  pins: PublicPin[]
  zones?: Zone[]
  // Styling customization
  embedPrimaryColor: string | null
  embedFontFamily: string | null
  embedHideStreetLabels: boolean
  embedReferenceOnly: boolean
  embedDefaultSatellite: boolean
}

// Shape types for drawing
type DrawMode = 'pin' | 'polygon' | null

// Pending shape state
interface PendingShape {
  type: 'pin' | 'polygon'
  // For pin
  lat?: number
  lng?: number
  // For polygon - GeoJSON geometry
  geometry?: GeoJSONGeometry
}

const CATEGORIES = [
  { id: 'question', label: 'An idea or question', icon: Lightbulb, color: '#F59E0B', bg: '#FEF3C7' },
  { id: 'negative', label: 'Negative', icon: ThumbsDown, color: '#EF4444', bg: '#FEE2E2' },
  { id: 'positive', label: 'Positive', icon: ThumbsUp, color: '#10B981', bg: '#D1FAE5' },
  { id: 'comment', label: 'Comment', icon: MessageCircle, color: '#6366F1', bg: '#E0E7FF' },
]

// Issue-reporter categories; labels shared with the admin tab and
// notification emails via lib/issues.
const ISSUE_CATEGORIES = [
  { id: 'noise', label: ISSUE_CATEGORY_LABELS.noise, icon: Volume2, color: '#EF4444', bg: '#FEE2E2' },
  { id: 'dust', label: ISSUE_CATEGORY_LABELS.dust, icon: Wind, color: '#F59E0B', bg: '#FEF3C7' },
  { id: 'traffic', label: ISSUE_CATEGORY_LABELS.traffic, icon: Car, color: '#8B5CF6', bg: '#EDE9FE' },
  { id: 'damage', label: ISSUE_CATEGORY_LABELS.damage, icon: Home, color: '#DC2626', bg: '#FEE2E2' },
  { id: 'safety', label: ISSUE_CATEGORY_LABELS.safety, icon: ShieldAlert, color: '#EF4444', bg: '#FEE2E2' },
  { id: 'hours', label: ISSUE_CATEGORY_LABELS.hours, icon: Clock, color: '#6366F1', bg: '#E0E7FF' },
  { id: 'other', label: ISSUE_CATEGORY_LABELS.other, icon: MoreHorizontal, color: '#6B7280', bg: '#F3F4F6' },
]

const MAX_PHOTO_BYTES = 4 * 1024 * 1024

// A project with no boundary or plan has nothing on the map to show where the
// site is, so a county-wide saved zoom just hides it.
const SITE_MIN_ZOOM = 14

// Project.mapZoom's schema default — what a project that has never had a view
// saved from the map editor still holds.
const UNSET_MAP_ZOOM = 10

/**
 * What to tell the submitter when the API refuses a submission. The API sends a
 * readable reason (and a Retry-After when it rate limits); a single
 * "please try again" threw all of that away.
 */
export function submitFailureMessage(
  status: number,
  retryAfter: string | null,
  serverError: string | null,
  fallback: string
): string {
  if (status === 429) {
    return `Too many submissions from this device. Please wait ${retryWaitLabel(retryAfter)} and send it again — nothing you typed has been lost.`
  }
  return serverError?.trim() || fallback
}

function retryWaitLabel(retryAfter: string | null): string {
  const seconds = Number(retryAfter)
  if (!Number.isFinite(seconds) || seconds <= 0) return 'a minute'
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`
  const minutes = Math.ceil(seconds / 60)
  return `${minutes} minute${minutes === 1 ? '' : 's'}`
}

/**
 * A spent read bucket is temporary, so it must not read as a missing project:
 * say what happened, name the wait and leave the visitor a way back in.
 */
export function loadBusyMessage(retryAfter: string | null): string {
  return `Too many requests from this device. The map will load again in about ${retryWaitLabel(retryAfter)}.`
}

// Shared by the main map embed (/embed/[id]) and the issue reporter
// (/embed/[id]/issues). issuesMode swaps the categories for
// construction-issue ones, requires name/email, allows a photo, and shows
// resolved reports with their resolution notes.
export function EmbedExperience({
  projectId,
  issuesMode = false,
}: {
  projectId: string
  issuesMode?: boolean
}) {
  const categories = issuesMode ? ISSUE_CATEGORIES : CATEGORIES

  const [project, setProject] = useState<ProjectData | null>(null)
  const [error, setError] = useState<string | null>(null)
  // A rate-limited load is worth retrying; a missing project is not.
  const [loadRetryable, setLoadRetryable] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [loading, setLoading] = useState(true)

  // Drawing state
  const [drawMode, setDrawMode] = useState<DrawMode>(null)
  const [pendingShape, setPendingShape] = useState<PendingShape | null>(null)
  const [showForm, setShowForm] = useState(false)

  // Form state
  const [selectedCategory, setSelectedCategory] = useState(issuesMode ? 'noise' : 'question')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitSuccess, setSubmitSuccess] = useState(false)
  // Id of the submission just accepted, shown as the submitter's reference
  const [submittedRef, setSubmittedRef] = useState<string | null>(null)
  const [voteError, setVoteError] = useState<string | null>(null)
  const [form, setForm] = useState({
    comment: '',
    name: '',
    email: '',
    gdprConsent: false,
    mailingConsent: false,
  })
  // Optional photo evidence on issue reports (uploaded on submit)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)

  // UI state - start collapsed on small screens so the sidebar doesn't cover
  // the top-right action buttons in narrow iframes (initialized on mount).
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [categoryFilters, setCategoryFilters] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(categories.map(c => [c.id, true]))
  )
  // Map type - will be set when project loads based on embedDefaultSatellite setting
  const [mapType, setMapType] = useState<'roadmap' | 'satellite' | null>(null)
  const [votedPins, setVotedPins] = useState<Set<string>>(new Set())

  // Coarse (touch) pointer detection for touch-appropriate draw copy
  const [isCoarsePointer, setIsCoarsePointer] = useState(false)

  // Visitor-adjustable opacity for image overlays (null until seeded from the
  // admin-configured value; visitor changes are client-side only, not persisted).
  const [overlayOpacity, setOverlayOpacity] = useState<number | null>(null)
  // Plan layers the visitor has switched off in the map key
  const [hiddenOverlayIds, setHiddenOverlayIds] = useState<Set<string>>(new Set())
  // Plan layers (zones) the visitor has switched off in the map key.
  const [hiddenZoneIds, setHiddenZoneIds] = useState<Set<string>>(new Set())
  const toggleZone = (id: string) => setHiddenZoneIds(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })
  const toggleOverlay = (id: string) => setHiddenOverlayIds(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  // Collapse the sidebar by default on small screens (narrow iframes)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (window.matchMedia('(max-width: 640px)').matches) {
        setSidebarCollapsed(true)
      }
      setIsCoarsePointer(window.matchMedia('(pointer: coarse)').matches)
    }
  }, [])

  // Load voted pins from localStorage on mount
  useEffect(() => {
    const storageKey = `voted_pins_${projectId}${issuesMode ? '_issues' : ''}`
    const stored = localStorage.getItem(storageKey)
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        setVotedPins(new Set(parsed))
      } catch {
        // Invalid data, ignore
      }
    }
  }, [projectId, issuesMode])

  useEffect(() => {
    fetch(`/api/embed/${projectId}${issuesMode ? '?mode=issues' : ''}`)
      .then(r => {
        // A spent read bucket is transient, so it must not land on the same
        // dead end as a project that does not exist.
        if (r.status === 429) {
          setError(loadBusyMessage(r.headers.get('Retry-After')))
          setLoadRetryable(true)
          setLoading(false)
          return null
        }
        if (!r.ok) throw new Error('Failed to load')
        return r.json()
      })
      .then(data => {
        if (!data) return
        setProject(data)
        // Set default map type based on project setting
        setMapType(data.embedDefaultSatellite ? 'satellite' : 'roadmap')
        setLoading(false)
      })
      .catch(err => {
        setError(issuesMode ? 'This issue reporter is not available' : 'This map is not available')
        setLoading(false)
      })
  }, [projectId, issuesMode, loadAttempt])

  // Exit draw mode on Escape (only while drawing and the form isn't open)
  useEffect(() => {
    if (!drawMode || showForm) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawMode(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawMode, showForm])

  // Handle map click for pins
  const handleMapClick = (lat: number, lng: number) => {
    if (drawMode === 'pin') {
      setPendingShape({ type: 'pin', lat, lng })
      setShowForm(true)
      setDrawMode(null)
    }
  }

  // Handle shape completion (polygons)
  const handleShapeComplete = (geometry: GeoJSONGeometry, type: 'polygon') => {
    setPendingShape({ type, geometry })
    setShowForm(true)
    setDrawMode(null)
  }

  const handlePhotoChange = (file: File | null) => {
    setSubmitError(null)
    if (photoPreview) URL.revokeObjectURL(photoPreview)
    if (!file) {
      setPhotoFile(null)
      setPhotoPreview(null)
      return
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoFile(null)
      setPhotoPreview(null)
      setSubmitError('Photo too large — maximum size is 4MB.')
      return
    }
    setPhotoFile(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  const handleSubmit = async () => {
    if (!pendingShape || !form.comment.trim() || !form.gdprConsent) return
    if (issuesMode && (!form.name.trim() || !form.email.trim())) return

    const genericFailure = issuesMode ? 'Failed to submit your report. Please try again.' : 'Failed to submit your feedback. Please try again.'
    setSubmitting(true)
    setSubmitError(null)
    try {
      // Issue reports can carry photo evidence: upload it first, then attach
      // the returned URL to the report.
      let photoUrl: string | null = null
      if (issuesMode && photoFile) {
        const formData = new FormData()
        formData.append('file', photoFile)
        const uploadResponse = await fetch(`/api/embed/${projectId}/issue-photo`, {
          method: 'POST',
          body: formData,
        })
        if (!uploadResponse.ok) {
          const uploadError = await uploadResponse.json().catch(() => null)
          throw new Error(uploadError?.error || 'Failed to upload photo')
        }
        photoUrl = (await uploadResponse.json()).url
      }

      let body: Record<string, unknown> = {
        shapeType: pendingShape.type,
        category: selectedCategory,
        comment: form.comment,
        name: form.name || null,
        gdprConsent: form.gdprConsent,
      }

      if (issuesMode) {
        body.mode = 'issues'
        body.email = form.email
        body.mailingConsent = form.mailingConsent
        if (photoUrl) body.photoUrl = photoUrl
      }

      if (pendingShape.type === 'pin') {
        body.latitude = pendingShape.lat
        body.longitude = pendingShape.lng
      } else {
        body.geometry = pendingShape.geometry
      }

      const response = await fetch(`/api/embed/${projectId}/pins`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })

      if (!response.ok) {
        const failure = await response.json().catch(() => null)
        throw new Error(submitFailureMessage(response.status, response.headers.get('Retry-After'), failure?.error ?? null, genericFailure))
      }

      // Consume the response so the request completes, but do NOT add the
      // pin to the visible map: submissions are moderated and would otherwise
      // appear published, then vanish on reload (looking like deletion). Its
      // id is the reference the submitter can quote back to the team.
      const created = await response.json().catch(() => null)
      setSubmittedRef(typeof created?.id === 'string' ? created.id : null)

      // Show an explicit success state instead of silently closing.
      setPendingShape(null)
      setDrawMode(null)
      setSubmitSuccess(true)
    } catch (err) {
      // Inline error (window.alert is blocked in cross-origin iframes).
      setSubmitError(err instanceof Error && err.message ? err.message : genericFailure)
    } finally {
      setSubmitting(false)
    }
  }

  const cancelDrawing = () => {
    setPendingShape(null)
    setShowForm(false)
    setDrawMode(null)
    setSubmitError(null)
    setSubmitSuccess(false)
    setSubmittedRef(null)
    setForm({ comment: '', name: '', email: '', gdprConsent: false, mailingConsent: false })
    setSelectedCategory(issuesMode ? 'noise' : 'question')
    handlePhotoChange(null)
  }

  const handleVote = async (pinId: string) => {
    if (!project) return

    // Check if already voted
    if (votedPins.has(pinId)) {
      return // Already voted, silently ignore
    }

    try {
      const response = await fetch(`/api/embed/${projectId}/pins/${pinId}/vote`, {
        method: 'POST'
      })

      if (!response.ok) throw new Error('Failed to vote')

      const { votes } = await response.json()

      // Update local state with new vote count
      setProject(prev => prev ? {
        ...prev,
        pins: prev.pins.map(p =>
          p.id === pinId ? { ...p, votes } : p
        )
      } : null)

      // Save voted pin to localStorage
      const newVotedPins = new Set(votedPins)
      newVotedPins.add(pinId)
      setVotedPins(newVotedPins)

      const storageKey = `voted_pins_${projectId}${issuesMode ? '_issues' : ''}`
      localStorage.setItem(storageKey, JSON.stringify(Array.from(newVotedPins)))
    } catch (err) {
      console.error('Failed to vote:', err)
      // Surface a brief inline error instead of failing silently.
      setVoteError('Could not register your vote. Please try again.')
      window.setTimeout(() => setVoteError(null), 4000)
    }
  }

  const toggleCategoryFilter = (categoryId: string) => {
    setCategoryFilters(prev => ({
      ...prev,
      [categoryId]: !prev[categoryId]
    }))
  }

  const getCategoryCount = (categoryId: string) => {
    if (!project) return 0
    return project.pins.filter(p => p.category === categoryId).length
  }

  const filteredPins = project?.pins.filter(p => categoryFilters[p.category] !== false) || []

  // Opening camera. Boundary layers and imported plans get framed by the map
  // itself (frameSite); when there are none, don't open wider than
  // SITE_MIN_ZOOM whatever the project has saved, or the site is nowhere to be
  // seen and feedback lands kilometres away.
  const siteFramed = (project?.zones?.length ?? 0) > 0 || (project?.overlays.length ?? 0) > 0
  const siteKnown = project?.latitude != null && project?.longitude != null
  const siteCenter: [number, number] = [project?.latitude ?? 51.5074, project?.longitude ?? -0.1278]
  const siteZoom = siteFramed ? project?.mapZoom || 15 : Math.max(project?.mapZoom || 15, SITE_MIN_ZOOM)
  // A camera captured in the map editor (or written by a plan import) is a
  // deliberate choice, so auto-framing is only for projects that never set
  // one. mapZoom is never null — new projects carry the schema default — so an
  // untouched camera is the one still sitting on it.
  const savedCamera = siteKnown && project?.mapZoom != null && project.mapZoom !== UNSET_MAP_ZOOM

  const visibleOverlays = useMemo(() => project?.overlays || [], [project?.overlays])

  // Seed the visitor opacity slider from the first overlay's admin-configured
  // opacity once the project loads, then let the visitor override it.
  useEffect(() => {
    if (overlayOpacity === null && project?.overlays?.length) {
      setOverlayOpacity(project.overlays[0].opacity ?? 0.7)
    }
  }, [project, overlayOpacity])
  const effectiveOverlayOpacity = overlayOpacity ?? (project?.overlays?.[0]?.opacity ?? 0.7)

  // Overlays handed to the map with the visitor-controlled opacity applied.
  const displayOverlays = useMemo(
    () => visibleOverlays.filter(o => !hiddenOverlayIds.has(o.id)).map(o => ({ ...o, opacity: effectiveOverlayOpacity })),
    [visibleOverlays, effectiveOverlayOpacity, hiddenOverlayIds]
  )

  // Get instruction text based on draw mode (touch-appropriate copy on coarse pointers)
  const getDrawModeInstruction = () => {
    switch (drawMode) {
      case 'pin':
        return isCoarsePointer ? 'Tap on the map to place your pin' : 'Click on the map to place your pin'
      case 'polygon':
        return isCoarsePointer
          ? 'Tap points to draw an area, then tap the first point to finish'
          : 'Click to draw an area. Double-click to close the shape.'
      default:
        return ''
    }
  }

  // Why Submit is unavailable — mirrors the guard in handleSubmit.
  const submitBlockedReason = !form.comment.trim()
    ? issuesMode ? 'Describe the issue to submit your report.' : 'Add a comment to submit your feedback.'
    : issuesMode && !form.name.trim()
    ? 'Add your name so the team can follow up.'
    : issuesMode && !form.email.trim()
    ? 'Add your email so the team can follow up.'
    : !form.gdprConsent
    ? 'Tick the consent box to submit.'
    : null

  // Get shape type label for form
  const getShapeLabel = () => {
    switch (pendingShape?.type) {
      case 'pin':
        return 'pin'
      case 'polygon':
        return 'area'
      default:
        return 'feedback'
    }
  }

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gray-50">
        <MapsScriptPreloader />
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
          <p className="text-gray-500">{issuesMode ? 'Loading issue reporter...' : 'Loading consultation map...'}</p>
        </div>
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <MapPin size={32} className="text-gray-400" />
          </div>
          <h1 className="text-xl font-semibold text-gray-900 mb-2">
            {loadRetryable ? 'One Moment' : issuesMode ? 'Issue Reporter Unavailable' : 'Map Unavailable'}
          </h1>
          <p className="text-gray-500">{error || (issuesMode ? 'This issue reporter is not available' : 'This consultation map is not available')}</p>
          {loadRetryable && (
            <button
              onClick={() => {
                setLoading(true)
                setError(null)
                setLoadRetryable(false)
                setLoadAttempt(n => n + 1)
              }}
              className="mt-4 px-5 py-2.5 bg-brand-600 text-white rounded-lg font-medium shadow hover:bg-brand-700 transition-colors"
            >
              Try again
            </button>
          )}
        </div>
      </div>
    )
  }

  // Get font URL for Google Fonts
  const fontFamily = project.embedFontFamily || 'DM Sans'
  const fontUrl = `https://fonts.googleapis.com/css2?family=${fontFamily.replace(/ /g, '+')}:wght@400;500;600;700&display=swap`
  const primaryColor = project.embedPrimaryColor || '#10B981'

  return (
    <>
      <link href={fontUrl} rel="stylesheet" />
      <style>{`
        :root {
          --embed-primary: ${primaryColor};
        }
        .bg-brand-600 { background-color: ${primaryColor} !important; }
        .bg-brand-700 { background-color: ${primaryColor} !important; filter: brightness(0.9); }
        .text-brand-600 { color: ${primaryColor} !important; }
        .border-brand-500 { border-color: ${primaryColor} !important; }
        .bg-brand-500 { background-color: ${primaryColor} !important; }
        .bg-brand-500\\/50 { background-color: ${primaryColor}80 !important; }
        .hover\\:bg-brand-500:hover { background-color: ${primaryColor} !important; }
        .bg-brand-50 { background-color: ${primaryColor}15 !important; }
        .ring-brand-300 { --tw-ring-color: ${primaryColor}50 !important; }
        .focus\\:ring-brand-500:focus { --tw-ring-color: ${primaryColor} !important; }
        .focus\\:border-brand-500:focus { border-color: ${primaryColor} !important; }
      `}</style>
      <div className="h-screen w-screen relative overflow-hidden" style={{ fontFamily: `'${fontFamily}', sans-serif` }}>
        {/* Map fills entire screen */}
        <EmbedMap
          center={siteCenter}
          zoom={siteZoom}
          frameSite={!savedCamera}
          siteRing={siteKnown}
          overlays={displayOverlays}
          pins={project.embedReferenceOnly ? [] : filteredPins}
          zones={(project.zones || []).filter(z => !hiddenZoneIds.has(z.id))}
          pendingPin={pendingShape?.type === 'pin' ? { lat: pendingShape.lat!, lng: pendingShape.lng! } : null}
          pendingShape={pendingShape && pendingShape.type === 'polygon' ? { type: pendingShape.type, geometry: pendingShape.geometry } : null}
          isAddingPin={drawMode === 'pin'}
          drawMode={drawMode}
          onMapClick={handleMapClick}
          onShapeComplete={handleShapeComplete}
          onVote={handleVote}
          mapType={mapType || 'satellite'}
          votedPins={votedPins}
          hideStreetLabels={project.embedHideStreetLabels || false}
          primaryColor={project.embedPrimaryColor || undefined}
          issuesMode={issuesMode}
        />

        {/* Feedback Buttons - Top Right (only if pins or drawing allowed and not reference mode) */}
        {!project.embedReferenceOnly && (project.allowPins || project.allowDrawing) && (
          <div className="absolute top-4 right-4 z-10 flex flex-col gap-2">
            {/* Add Pin Button */}
            {project.allowPins && (
              <button
                onClick={() => {
                  if (drawMode === 'pin') {
                    cancelDrawing()
                  } else {
                    setDrawMode('pin')
                  }
                }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium shadow-lg transition-all ${
                  drawMode === 'pin'
                    ? 'bg-brand-700 text-white ring-2 ring-brand-300'
                    : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
                }`}
              >
                {issuesMode ? <HardHat size={18} /> : <MapPin size={18} />}
                <span>{issuesMode ? 'Report an Issue' : 'Add Pin'}</span>
              </button>
            )}

            {/* Draw Area Button */}
            {project.allowDrawing && (
              <button
                onClick={() => {
                  if (drawMode === 'polygon') {
                    cancelDrawing()
                  } else {
                    setDrawMode('polygon')
                  }
                }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium shadow-lg transition-all ${
                  drawMode === 'polygon'
                    ? 'bg-brand-700 text-white ring-2 ring-brand-300'
                    : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
                }`}
              >
                <Pentagon size={18} />
                <span>Draw Area</span>
              </button>
            )}
          </div>
        )}

        {/* Instruction Banner - Top Center (when drawing) */}
        {drawMode && !showForm && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 bg-brand-600 text-white pl-6 pr-3 py-3 rounded-lg shadow-lg flex items-center gap-3 max-w-[calc(100vw-2rem)]">
            <p className="font-medium text-sm">{getDrawModeInstruction()}</p>
            <button
              onClick={() => setDrawMode(null)}
              aria-label="Cancel drawing"
              className="flex items-center gap-1 px-3 py-1.5 bg-white/20 hover:bg-white/30 rounded-md text-sm font-medium transition-colors whitespace-nowrap"
            >
              <X size={16} /> Cancel
            </button>
          </div>
        )}

        {/* Vote error toast */}
        {voteError && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 bg-red-600 text-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 text-sm">
            <AlertCircle size={16} /> {voteError}
          </div>
        )}

        {/* Left Sidebar (in reference mode it holds only the map key).
            Expanded on a phone it is full width, so it drops below the
            top-right action buttons rather than covering them. */}
        {(!project.embedReferenceOnly || (project.zones?.length ?? 0) > 0) && (
        <div className={`absolute left-4 z-10 flex flex-col pointer-events-none transition-all duration-300 ${sidebarCollapsed ? 'top-4 w-auto' : 'top-32 right-4 bottom-[10.5rem] sm:top-4 sm:bottom-auto sm:right-auto sm:w-80'}`}>
          {/* Sidebar Header */}
          <div className={`bg-brand-600 p-4 flex items-start justify-between shrink-0 pointer-events-auto ${sidebarCollapsed ? 'rounded-xl' : 'rounded-t-xl'}`}>
            {!sidebarCollapsed && (
              <div className="text-white flex-1 mr-3">
                <h2 className="font-bold text-lg">{issuesMode ? 'Report a Construction Issue' : project.embedReferenceOnly ? project.name : 'Feedback Map'}</h2>
                {!project.embedReferenceOnly && (
                  <p className="text-brand-200 text-sm mt-1">
                    {issuesMode
                      ? 'Reports go directly to the project team.'
                      : 'Click feedback to view details or add your own.'}
                  </p>
                )}
              </div>
            )}
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              aria-label={sidebarCollapsed ? 'Show the map legend' : 'Hide the map legend'}
              aria-expanded={!sidebarCollapsed}
              className="p-2 bg-brand-500/50 hover:bg-brand-500 rounded-lg transition-colors text-white shrink-0"
            >
              {sidebarCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            </button>
          </div>

          {/* Sidebar Content. On mobile the panel is full-width, so the column
              is bounded above the basemap pill and Google's zoom stack in the
              bottom-right; the content shrinks into whatever room is left
              rather than being drawn over them. */}
          {!sidebarCollapsed && (
            <div className="bg-white rounded-b-xl shadow-lg min-h-0 pointer-events-auto sm:max-h-[calc(100vh-6rem)] overflow-y-auto">
              <div className="p-4">
                {project.embedReferenceOnly ? null : issuesMode ? (
                  <div className="space-y-3">
                    <ol className="space-y-3">
                      {[
                        `Click "Report an Issue", then place a pin${project.allowDrawing ? ' (or draw an area)' : ''} where the problem is`,
                        'Describe the issue and add a photo if it helps',
                        'The project team reviews every report and follows up with you by email',
                      ].map((step, i) => (
                        <li key={i} className="flex items-start gap-3">
                          <span className="w-6 h-6 shrink-0 rounded-full bg-brand-50 text-brand-600 text-sm font-semibold flex items-center justify-center">{i + 1}</span>
                          <span className="text-sm text-gray-700">{step}</span>
                        </li>
                      ))}
                    </ol>
                    <p className="text-xs text-gray-500 border-t border-gray-100 pt-3">
                      Reports are private — they go to the project team and are never displayed publicly.
                    </p>
                  </div>
                ) : (
                <>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
                  Categories
                </p>
                <div className="space-y-2">
                  {categories.map(cat => {
                    const count = getCategoryCount(cat.id)
                    const isEnabled = categoryFilters[cat.id]
                    return (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between p-3 border border-gray-100 rounded-xl hover:border-gray-200 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-10 h-10 rounded-xl flex items-center justify-center"
                            style={{ backgroundColor: cat.bg }}
                          >
                            <cat.icon size={20} style={{ color: cat.color }} />
                          </div>
                          <div>
                            <p className="font-medium text-gray-900 text-sm">{cat.label}</p>
                            <p className="text-xs text-gray-400">{count} item{count !== 1 ? 's' : ''}</p>
                          </div>
                        </div>
                        {/* Toggle Switch */}
                        <button
                          onClick={() => toggleCategoryFilter(cat.id)}
                          role="switch"
                          aria-checked={isEnabled}
                          aria-label={`Show ${cat.label} on the map`}
                          className={`relative w-12 h-7 rounded-full transition-colors ${
                            isEnabled ? 'bg-brand-500' : 'bg-gray-200'
                          }`}
                        >
                          <div
                            className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                              isEnabled ? 'left-6' : 'left-1'
                            }`}
                          />
                        </button>
                      </div>
                    )
                  })}
                </div>
                </>
                )}
                {(project.zones?.length ?? 0) > 0 && (
                  <MapKey
                    layers={(project.zones || []).map(z => ({ id: z.id, name: z.name, color: z.color, outline: z.strokeColor, kind: z.kind, lineStyle: z.lineStyle, icon: z.icon, iconImage: z.iconImage })).reverse()}
                    hiddenIds={hiddenZoneIds}
                    onToggle={toggleZone}
                    defaultOpen
                    className={project.embedReferenceOnly ? '' : 'mt-4 border-t border-gray-100 pt-4'}
                  />
                )}
              </div>
            </div>
          )}
        </div>
        )}

        {/* Map Type Button - Bottom Right, clear of Google's zoom buttons
            (bottom-right, ~90px tall) which it used to sit on top of. */}
        {mapType && (
          <button
            onClick={() => setMapType(mapType === 'satellite' ? 'roadmap' : 'satellite')}
            className="absolute bottom-28 right-4 z-10 bg-brand-600 text-white px-5 py-2.5 rounded-lg font-medium shadow-lg hover:bg-brand-700 transition-colors"
          >
            {mapType === 'satellite' ? 'Map' : 'Satellite'}
          </button>
        )}

        {/* Overlay opacity - Bottom Left (visitor-adjustable) */}
        {visibleOverlays.length > 0 && (
          <div className="absolute left-4 z-10 bottom-4">
            <div
              className="bg-white/95 backdrop-blur rounded-xl shadow-lg px-3 py-2 flex items-center gap-2.5 max-w-[calc(100vw-2rem)]"
              title="Adjust overlay transparency"
            >
              <Layers size={16} className="shrink-0" style={{ color: primaryColor }} />
              <span className="hidden sm:inline text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                Overlay
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={effectiveOverlayOpacity}
                onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                aria-label="Overlay opacity"
                className="w-28 sm:w-36 h-2 cursor-pointer"
                style={{ accentColor: primaryColor }}
              />
              <span className="text-xs font-medium text-gray-600 tabular-nums w-8 text-right">
                {Math.round(effectiveOverlayOpacity * 100)}%
              </span>
            </div>
          </div>
        )}

        {/* Success Confirmation Panel */}
        {showForm && submitSuccess && (
          <div className="absolute inset-0 z-20 bg-black/30 flex items-end sm:items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 text-center">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-8 h-8 text-green-600" />
              </div>
              <h2 className="text-xl font-semibold text-gray-900 mb-2">Thank you</h2>
              <p className="text-gray-600 mb-4">
                {issuesMode
                  ? 'Your report has been passed to the project team. They will follow up with you by email if needed.'
                  : 'Your comment has been received by the project team and is waiting to be reviewed. It will appear on the map once it has been published.'}
              </p>
              {/* The form is gone once this shows, so keep a copy of what was
                  sent and the reference to quote — nothing else records it. */}
              {form.comment.trim() && (
                <blockquote className={`p-3 bg-gray-50 border border-gray-200 rounded-lg text-left text-sm text-gray-600 max-h-32 overflow-y-auto whitespace-pre-line ${submittedRef ? 'mb-4' : 'mb-6'}`}>
                  {form.comment.trim()}
                </blockquote>
              )}
              {submittedRef && (
                <p className="text-xs text-gray-500 mb-6">
                  Your reference: <span className="font-mono font-medium text-gray-700">{submittedRef.slice(-8).toUpperCase()}</span>
                </p>
              )}
              <button
                onClick={cancelDrawing}
                className="w-full px-4 py-2.5 bg-brand-600 text-white rounded-lg hover:bg-brand-700 font-medium transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* Feedback Form Modal */}
        {showForm && !submitSuccess && pendingShape && (
          <div className="absolute inset-0 z-20 bg-black/30 flex items-end sm:items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-auto">
              {/* Form Header */}
              <div className="bg-gradient-to-r from-brand-600 to-brand-600 text-white px-5 py-4 rounded-t-xl">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-lg">{issuesMode ? 'Report a Construction Issue' : 'Leave Feedback'}</h2>
                  <button
                    onClick={cancelDrawing}
                    className="p-1 hover:bg-white/20 rounded transition-colors"
                  >
                    <X size={20} />
                  </button>
                </div>
                <p className="text-brand-200 text-sm mt-1">
                  {issuesMode
                    ? `Describe the issue at this ${getShapeLabel() === 'area' ? 'area' : 'location'}`
                    : `Share your thoughts about this ${getShapeLabel()}`}
                </p>
              </div>

              <div className="p-5 space-y-4">
                {/* Category Selection */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {issuesMode ? 'Type of issue' : 'Type of feedback'}
                  </label>
                  <div className="space-y-2">
                    {categories.map(cat => (
                      <button
                        key={cat.id}
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`w-full flex items-center gap-3 p-3 rounded-lg border-2 transition-all ${
                          selectedCategory === cat.id
                            ? 'border-brand-500 bg-brand-50'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center"
                          style={{ backgroundColor: cat.bg }}
                        >
                          <cat.icon size={20} style={{ color: cat.color }} />
                        </div>
                        <span className="font-medium text-gray-700">{cat.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Comment */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {issuesMode ? 'Describe the issue *' : 'Your comment *'}
                  </label>
                  <textarea
                    value={form.comment}
                    onChange={(e) => setForm({ ...form, comment: e.target.value })}
                    placeholder={issuesMode
                      ? 'What happened, and when? Include anything that will help the team put it right.'
                      : `What would you like to share about this ${getShapeLabel()}?`}
                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 resize-none"
                    rows={4}
                    maxLength={2000}
                  />
                  <p className="text-xs text-gray-400 mt-1 text-right">
                    {form.comment.length}/2000
                  </p>
                </div>

                {/* Photo evidence (issue reports only) */}
                {issuesMode && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Photo (optional)
                    </label>
                    {photoPreview ? (
                      <div className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photoPreview}
                          alt="Photo to attach to this report"
                          className="w-full max-h-40 object-cover rounded-lg border border-gray-200"
                        />
                        <button
                          onClick={() => handlePhotoChange(null)}
                          aria-label="Remove photo"
                          className="absolute top-2 right-2 w-7 h-7 flex items-center justify-center bg-white/90 hover:bg-white rounded-full shadow"
                        >
                          <X size={16} className="text-gray-600" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 w-full p-3 border-2 border-dashed border-gray-300 rounded-lg text-gray-500 hover:border-gray-400 cursor-pointer transition-colors">
                        <Camera size={18} />
                        <span className="text-sm font-medium">Add a photo</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
                          className="hidden"
                          onChange={(e) => handlePhotoChange(e.target.files?.[0] || null)}
                        />
                      </label>
                    )}
                  </div>
                )}

                {/* Name / contact details */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {issuesMode ? 'Name *' : 'Name (optional)'}
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Your name"
                    className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
                    maxLength={100}
                  />
                  {/* Map feedback is email-free by design, so say where to go
                      for an answer rather than leaving people waiting for one. */}
                  {!issuesMode && (
                    <p className="text-xs text-gray-400 mt-1">
                      Map comments are read by the project team but not answered individually.{' '}
                      <a
                        href={`/embed/${projectId}/enquiry`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-brand-600 hover:underline"
                      >
                        Send an enquiry
                      </a>{' '}
                      if you would like a reply.
                    </p>
                  )}
                </div>

                {issuesMode && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Email *
                    </label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="you@example.com"
                      className="w-full p-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
                      maxLength={255}
                    />
                    <p className="text-xs text-gray-400 mt-1">
                      So the project team can follow up with you about this issue. Never shown publicly.
                    </p>
                  </div>
                )}

                {/* Moderation Notice */}
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                  <p className="text-sm text-amber-800">
                    <strong>Please note:</strong> {issuesMode
                      ? 'Your report goes directly to the project team and is never displayed publicly. The team can follow up with you by email.'
                      : 'All comments are moderated before being published. There may be a short delay between submitting your feedback and it appearing on the map.'}
                  </p>
                </div>

                {issuesMode && (
                  <div className="flex items-start gap-3">
                    <input
                      id="mailingConsent"
                      type="checkbox"
                      checked={form.mailingConsent}
                      onChange={e => setForm({ ...form, mailingConsent: e.target.checked })}
                      className="mt-1 w-4 h-4 text-brand-600 border-gray-300 rounded focus:ring-brand-600"
                    />
                    <label htmlFor="mailingConsent" className="text-xs text-gray-600">
                      Email me project updates (you can unsubscribe at any time)
                    </label>
                  </div>
                )}

                {/* GDPR Consent */}
                <div className="space-y-3 pt-2 border-t border-gray-200">
                  <div className="flex items-start gap-3">
                    <input
                      id="gdprConsent"
                      type="checkbox"
                      checked={form.gdprConsent}
                      onChange={e => setForm({ ...form, gdprConsent: e.target.checked })}
                      className="mt-1 w-4 h-4 text-brand-600 border-gray-300 rounded focus:ring-brand-600"
                    />
                    <label htmlFor="gdprConsent" className="text-xs text-gray-600">
                      {issuesMode
                        ? 'I consent to my report and contact details being processed by the project team so they can investigate and respond. *'
                        : 'I consent to my feedback being displayed publicly and processed by the project team. *'}{' '}
                      <a href="/privacy" target="_blank" className="text-brand-600 hover:underline">
                        Privacy Policy
                      </a>
                    </label>
                  </div>
                </div>

                {/* Inline submit error (window.alert is blocked in iframes) */}
                {submitError && (
                  <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg">
                    <AlertCircle size={18} className="text-red-600 flex-shrink-0 mt-0.5" />
                    <p className="text-sm text-red-700">{submitError}</p>
                  </div>
                )}

                {/* Submit — say what is still missing, since the button gives
                    no clue why it is greyed out. */}
                {submitBlockedReason && !submitting && (
                  <p id="submit-blocked-reason" className="text-xs text-gray-500 pt-2">{submitBlockedReason}</p>
                )}
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={cancelDrawing}
                    className="flex-1 px-4 py-2.5 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSubmit}
                    disabled={Boolean(submitBlockedReason) || submitting}
                    aria-describedby={submitBlockedReason ? 'submit-blocked-reason' : undefined}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-brand-600 text-white rounded-lg hover:bg-brand-700 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {submitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        Submitting...
                      </>
                    ) : (
                      <>
                        <Send size={18} /> Submit
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
