'use client'

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, FileText, TriangleAlert, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { fetchJson } from '@/lib/fetch-json'
import type { FormFieldDef } from '@/lib/form-fields'
import { assembleDrafts, sanitisePaperData, type LeftOutPage, type PageReading } from '@/lib/paper-responses'
import {
  ACCEPTED_FILES, MAX_PAGES, PageFileError, pageBase64, pagesFromFiles, releasePages, type ScannedPage,
} from '@/lib/paper-pages'
import { PaperAnswerFields } from './PaperAnswerFields'

// Adds completed paper forms to a feedback form as hard-copy responses:
// choose the scans → each page is read against the form's questions → the
// team checks every form beside its scan → save. The scans stay in the
// browser; only the checked answers are saved.

interface Props {
  projectId: string
  formId: string
  formName: string
  fields: FormFieldDef[]
  onClose: () => void
}

/** One paper form under review. */
interface Draft {
  id: number
  /** Positions of its pages in the scanned stack. */
  pages: number[]
  data: Record<string, unknown>
  unsure: string[]
  /** Left out of the save by the reviewer. */
  out: boolean
}

type Step = 'pick' | 'reading' | 'unread' | 'review'

// Pages read at once. Each is its own request, so a long stack is neither one
// slow request nor one over the platform's size limit.
const PARALLEL = 3
// Answers that mean every other page would fail the same way.
const STOPS_READING = new Set([400, 401, 403, 404, 422, 503])

const REASON: Record<LeftOutPage['reason'], string> = {
  blank: 'Blank page',
  other: 'Not a page of this form',
  empty: 'Nothing filled in',
  unread: 'Could not be read',
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function PaperResponsesModal({ projectId, formId, formName, fields, onClose }: Props) {
  const queryClient = useQueryClient()
  const [step, setStep] = useState<Step>('pick')
  const [pages, setPages] = useState<ScannedPage[]>([])
  const [files, setFiles] = useState<Array<{ source: number; name: string }>>([])
  const [preparing, setPreparing] = useState<number | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [readCount, setReadCount] = useState(0)
  const [unreadPages, setUnreadPages] = useState<ScannedPage[]>([])
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [leftOut, setLeftOut] = useState<LeftOutPage[]>([])
  const [currentId, setCurrentId] = useState<number | null>(null)
  const [view, setView] = useState<'forms' | 'leftOut'>('forms')
  const [zoomed, setZoomed] = useState<string | null>(null)
  const [receivedOn, setReceivedOn] = useState(today)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmUnchecked, setConfirmUnchecked] = useState(false)

  const dialog = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const answersPane = useRef<HTMLDivElement>(null)
  const nextSource = useRef(0)
  const nextDraft = useRef(0)
  // Readings by page (its object URL), so a stopped or part-failed pass reads only what is still missing.
  const readings = useRef(new Map<string, PageReading>())
  const pass = useRef<{ run: number; abort: AbortController | null }>({ run: 0, abort: null })
  const livePages = useRef<ScannedPage[]>([])
  useEffect(() => { livePages.current = pages }, [pages])

  useEffect(() => {
    dialog.current?.focus()
    const running = pass.current
    return () => {
      running.run++
      running.abort?.abort()
      releasePages(livePages.current)
    }
  }, [])

  const close = () => {
    if (save.isPending) return
    const hasWork = step !== 'pick' || readings.current.size > 0
    if (hasWork && !confirm('Close without saving? The pages read so far will be lost.')) return
    onClose()
  }

  // ---- choosing files -------------------------------------------------------

  const addFiles = async (picked: File[]) => {
    if (picked.length === 0 || preparing !== null) return
    setPickError(null)
    setPreparing(0)
    const first = nextSource.current
    nextSource.current += picked.length
    try {
      const added = await pagesFromFiles(picked, MAX_PAGES - pages.length, first, setPreparing)
      const names = new Map<number, string>()
      for (const page of added) if (!names.has(page.source)) names.set(page.source, page.label.replace(/, page \d+$/, ''))
      setPages(p => [...p, ...added])
      setFiles(f => [...f, ...Array.from(names, ([source, name]) => ({ source, name }))])
    } catch (error) {
      setPickError(error instanceof PageFileError ? error.message : 'Could not open those files')
    } finally {
      setPreparing(null)
    }
  }

  const removeFile = (source: number) => {
    const removed = pages.filter(p => p.source === source)
    for (const page of removed) readings.current.delete(page.url)
    releasePages(removed)
    setPages(p => p.filter(page => page.source !== source))
    setFiles(f => f.filter(file => file.source !== source))
  }

  // ---- reading --------------------------------------------------------------

  const readPages = async () => {
    const targets = pages.filter(p => !readings.current.has(p.url))
    const run = ++pass.current.run
    const abort = new AbortController()
    pass.current.abort = abort
    setPickError(null)
    setReadCount(pages.length - targets.length)
    setStep('reading')

    let next = 0
    let stopped: string | null = null
    const worker = async () => {
      while (next < targets.length && !stopped && !abort.signal.aborted) {
        const page = targets[next++]
        try {
          const res = await fetch(`/api/projects/${projectId}/forms/${formId}/responses/read`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ base64: await pageBase64(page), mediaType: 'image/jpeg' }),
            signal: abort.signal,
          })
          if (res.ok) {
            readings.current.set(page.url, await res.json())
            if (run === pass.current.run) setReadCount(n => n + 1)
          } else if (STOPS_READING.has(res.status)) {
            const body = await res.json().catch(() => null)
            stopped = (body && typeof body.error === 'string' && body.error) || 'The pages could not be read'
            abort.abort()
          }
        } catch {
          // A failed or timed-out page is offered again once the pass ends.
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, targets.length) }, worker))
    if (run !== pass.current.run) return
    const unread = pages.filter(p => !readings.current.has(p.url))
    if (stopped) {
      setPickError(stopped)
      setStep('pick')
    } else if (unread.length > 0) {
      setUnreadPages(unread)
      setStep('unread')
    } else {
      startReview()
    }
  }

  const stopReading = () => {
    pass.current.run++
    pass.current.abort?.abort()
    setStep('pick')
  }

  const startReview = () => {
    const assembled = assembleDrafts(fields, pages.map(p => readings.current.get(p.url) ?? null))
    const made = assembled.drafts.map(d => ({ ...d, id: nextDraft.current++, out: false }))
    setDrafts(made)
    setLeftOut(assembled.leftOut)
    setCurrentId(made[0]?.id ?? null)
    setView(made.length ? 'forms' : 'leftOut')
    setStep('review')
  }

  // ---- review ---------------------------------------------------------------

  const index = drafts.findIndex(d => d.id === currentId)
  const current = index >= 0 ? drafts[index] : null
  const kept = drafts.filter(d => !d.out)
  const unchecked = kept.reduce((n, d) => n + d.unsure.length, 0)

  const show = (id: number) => {
    setCurrentId(id)
    setView('forms')
    setZoomed(null)
    setSaveError(null)
    setConfirmUnchecked(false)
    answersPane.current?.scrollTo({ top: 0 })
  }

  const update = (id: number, change: (draft: Draft) => Draft) => {
    setDrafts(ds => ds.map(d => (d.id === id ? change(d) : d)))
    setSaveError(null)
    setConfirmUnchecked(false)
  }

  const changeAnswers = (id: number, changes: Record<string, unknown>) => update(id, d => {
    const data = { ...d.data }
    for (const key of Object.keys(changes)) {
      if (changes[key] === undefined) delete data[key]
      else data[key] = changes[key]
    }
    // An answer the reviewer has set no longer needs checking.
    return { ...d, data, unsure: d.unsure.filter(k => !(k in changes)) }
  })

  /** The form a left-out page most likely belongs to: the one that starts nearest before it. */
  const formBefore = (page: number) => {
    let found = -1
    drafts.forEach((d, i) => { if (d.pages[0] < page) found = i })
    return found
  }

  const enterByHand = (page: number) => {
    const id = nextDraft.current++
    setDrafts(ds => [...ds, { id, pages: [page], data: {}, unsure: [], out: false }].sort((a, b) => a.pages[0] - b.pages[0]))
    setLeftOut(l => l.filter(p => p.page !== page))
    show(id)
  }

  const addToForm = (page: number, id: number) => {
    update(id, d => ({ ...d, pages: [...d.pages, page].sort((a, b) => a - b) }))
    setLeftOut(l => l.filter(p => p.page !== page))
    show(id)
  }

  const save = useMutation({
    mutationFn: () => fetchJson<{ saved: number }>(`/api/projects/${projectId}/forms/${formId}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ receivedOn, responses: kept.map(d => ({ data: d.data })) }),
    }),
    onSuccess: ({ saved }) => {
      queryClient.invalidateQueries({ queryKey: ['form-responses', formId] })
      queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      toast.success(`${count(saved, 'paper response')} added`)
      onClose()
    },
    onError: (error: Error) => setSaveError(error.message || 'Could not save — nothing was added'),
  })

  const trySave = (uncheckedAccepted: boolean) => {
    const blank = kept.find(d => Object.keys(sanitisePaperData(fields, d.data)).length === 0)
    if (blank) {
      show(blank.id)
      setSaveError('This form has no answers. Fill it in or leave it out.')
      return
    }
    if (unchecked > 0 && !uncheckedAccepted) {
      setConfirmUnchecked(true)
      return
    }
    setSaveError(null)
    setConfirmUnchecked(false)
    save.mutate()
  }

  // ---- render ---------------------------------------------------------------

  const wide = step === 'review'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onKeyDown={e => { if (e.key === 'Escape') close() }}>
      {/* Not click-to-dismiss: a stray click must not throw away a stack of read forms. */}
      <div className="fixed inset-0 bg-black/50" aria-hidden="true" />
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Add paper responses to ${formName}`}
        className={`relative bg-white rounded-xl shadow-xl w-full flex flex-col outline-none ${wide ? 'max-w-6xl h-[90vh]' : 'max-w-lg max-h-[90vh]'}`}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900">Add paper responses</h2>
            <p className="text-sm text-slate-500 truncate">{formName}</p>
          </div>
          <button type="button" onClick={close} className="btn-icon -mr-2" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {step === 'pick' && (
          <>
            <div className="px-6 py-5 space-y-4 overflow-y-auto">
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={ACCEPTED_FILES}
                className="hidden"
                onChange={e => {
                  const picked = Array.from(e.target.files ?? [])
                  e.target.value = ''
                  void addFiles(picked)
                }}
              />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                onDragOver={e => { e.preventDefault(); setDragging(true) }}
                onDragLeave={() => setDragging(false)}
                onDrop={e => {
                  e.preventDefault()
                  setDragging(false)
                  void addFiles(Array.from(e.dataTransfer.files))
                }}
                disabled={preparing !== null}
                className={`w-full flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-sm transition-colors ${
                  dragging ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {preparing !== null ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    <span className="text-slate-600" aria-live="polite">
                      {preparing > 0 ? `Preparing page ${preparing + 1}…` : 'Preparing pages…'}
                    </span>
                  </>
                ) : (
                  <>
                    <Upload size={22} className="text-slate-400" aria-hidden="true" />
                    <span className="font-medium text-slate-800">{pages.length ? 'Add more scans or photos' : 'Choose scans or photos'}</span>
                    <span className="text-slate-500">PDF, JPEG, PNG or WebP</span>
                  </>
                )}
              </button>
              <p className="text-sm text-slate-600">Keep each form’s pages together and in order.</p>

              {files.length > 0 && (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {files.map(file => {
                    const n = pages.filter(p => p.source === file.source).length
                    return (
                      <li key={file.source} className="flex items-center gap-3 px-3 py-2 text-sm">
                        <FileText size={16} className="text-slate-400 flex-shrink-0" aria-hidden="true" />
                        <span className="truncate text-slate-800">{file.name}</span>
                        <span className="ml-auto flex-shrink-0 text-slate-500">{count(n, 'page')}</span>
                        <button type="button" onClick={() => removeFile(file.source)} className="text-slate-400 hover:text-slate-600" aria-label={`Remove ${file.name}`}>
                          <X size={16} />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
              {pickError && <p className="text-sm text-red-600" role="alert">{pickError}</p>}
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button type="button" onClick={close} className="btn-secondary">Cancel</button>
              <button type="button" onClick={() => void readPages()} disabled={pages.length === 0 || preparing !== null} className="btn-primary">
                Read {count(pages.length, 'page')}
              </button>
            </div>
          </>
        )}

        {step === 'reading' && (
          <>
            <div className="px-6 py-8 space-y-3">
              <p className="text-sm text-slate-700" aria-live="polite">{readCount} of {count(pages.length, 'page')} read</p>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={pages.length} aria-valuenow={readCount}>
                <div className="h-full bg-brand-600 transition-all" style={{ width: `${pages.length ? (readCount / pages.length) * 100 : 0}%` }} />
              </div>
            </div>
            <div className="flex justify-end px-6 py-4 border-t border-slate-100">
              <button type="button" onClick={stopReading} className="btn-secondary">Stop</button>
            </div>
          </>
        )}

        {step === 'unread' && (
          <>
            <div className="px-6 py-5 space-y-3 overflow-y-auto">
              <p className="text-sm text-slate-800">
                {unreadPages.length} of {count(pages.length, 'page')} could not be read.
              </p>
              <ul className="text-sm text-slate-600 space-y-1">
                {unreadPages.map(p => <li key={p.url} className="truncate">{p.label}</li>)}
              </ul>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100">
              <button type="button" onClick={startReview} className="btn-secondary">Continue without them</button>
              <button type="button" onClick={() => void readPages()} className="btn-primary">Try again</button>
            </div>
          </>
        )}

        {step === 'review' && (
          <>
            {leftOut.length > 0 && drafts.length > 0 && (
              <div className="flex gap-1 px-6 border-b border-slate-100" role="tablist" aria-label="Scanned pages">
                {([['forms', `Forms (${drafts.length})`], ['leftOut', `Pages left out (${leftOut.length})`]] as const).map(([id, label]) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={view === id}
                    onClick={() => setView(id)}
                    className={`px-3 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
                      view === id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {view === 'leftOut' || !current ? (
              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
                {drafts.length === 0 && <p className="text-sm text-slate-800 mb-4">No completed forms were found in these pages.</p>}
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {leftOut.map(({ page, reason }) => {
                    const before = formBefore(page)
                    return (
                      <li key={page} className="rounded-xl border border-slate-200 p-3 space-y-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={pages[page].url} alt="" className="w-full h-48 object-contain bg-slate-50 rounded-lg" />
                        <p className="text-sm text-slate-800 truncate">{pages[page].label}</p>
                        <p className="text-sm text-slate-500">{REASON[reason]}</p>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => enterByHand(page)} className="btn-secondary text-sm py-1.5">Enter by hand</button>
                          {before >= 0 && (
                            <button type="button" onClick={() => addToForm(page, drafts[before].id)} className="btn-secondary text-sm py-1.5">
                              Add to form {before + 1}
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
                <div className="lg:w-1/2 lg:overflow-y-auto bg-slate-100 p-4 space-y-4">
                  {current.pages.map(p => {
                    const page = pages[p]
                    const large = zoomed === page.url
                    return (
                      <figure key={page.url}>
                        <div className="overflow-auto rounded-lg border border-slate-200 bg-white max-h-[75vh]">
                          <button
                            type="button"
                            onClick={() => setZoomed(large ? null : page.url)}
                            className={`block ${large ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
                            style={{ width: large ? '200%' : '100%' }}
                            aria-label={large ? `Shrink ${page.label}` : `Enlarge ${page.label}`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={page.url} alt={page.label} className="w-full" />
                          </button>
                        </div>
                        <figcaption className="text-xs text-slate-500 mt-1 truncate">{page.label}</figcaption>
                      </figure>
                    )
                  })}
                </div>

                <div ref={answersPane} className="lg:w-1/2 lg:overflow-y-auto px-5 py-4">
                  <div className="flex items-center gap-2 flex-wrap mb-3">
                    <button
                      type="button"
                      onClick={() => show(drafts[index - 1].id)}
                      disabled={index === 0}
                      className="btn-icon disabled:opacity-40"
                      aria-label="Previous form"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <select
                      value={current.id}
                      onChange={e => show(Number(e.target.value))}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                      aria-label="Form"
                    >
                      {drafts.map((d, i) => (
                        <option key={d.id} value={d.id}>
                          Form {i + 1} of {drafts.length}{d.out ? ' — left out' : d.unsure.length ? ` — ${d.unsure.length} to check` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => show(drafts[index + 1].id)}
                      disabled={index === drafts.length - 1}
                      className="btn-icon disabled:opacity-40"
                      aria-label="Next form"
                    >
                      <ChevronRight size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => update(current.id, d => ({ ...d, out: !d.out }))}
                      className="ml-auto text-sm text-slate-600 hover:text-slate-900 hover:underline"
                    >
                      {current.out ? 'Put this form back' : 'Leave this form out'}
                    </button>
                  </div>

                  {saveError && !save.isError && <p className="text-sm text-red-600 mb-3" role="alert">{saveError}</p>}

                  {current.out ? (
                    <p className="text-sm text-slate-500 px-3 py-6">This form will not be saved.</p>
                  ) : (
                    <PaperAnswerFields
                      fields={fields}
                      data={current.data}
                      unsure={current.unsure}
                      onChange={changes => changeAnswers(current.id, changes)}
                      onChecked={keys => update(current.id, d => ({ ...d, unsure: d.unsure.filter(k => !keys.includes(k)) }))}
                    />
                  )}
                </div>
              </div>
            )}

            <div className="flex items-end justify-between gap-4 flex-wrap px-6 py-4 border-t border-slate-100">
              <label className="text-sm text-slate-600">
                <span className="block mb-1">Received on</span>
                <input
                  type="date"
                  value={receivedOn}
                  max={today()}
                  onChange={e => setReceivedOn(e.target.value || today())}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
              </label>
              <div className="flex items-center gap-3 flex-wrap justify-end">
                {save.isError && saveError && <p className="text-sm text-red-600" role="alert">{saveError}</p>}
                {confirmUnchecked ? (
                  <>
                    <p className="flex items-center gap-1.5 text-sm text-amber-800" role="alert">
                      <TriangleAlert size={14} aria-hidden="true" />
                      {count(unchecked, 'answer is', 'answers are')} still marked to check.
                    </p>
                    <button
                      type="button"
                      onClick={() => { const first = kept.find(d => d.unsure.length > 0); if (first) show(first.id) }}
                      className="btn-secondary"
                    >
                      Show me
                    </button>
                    <button type="button" onClick={() => trySave(true)} disabled={save.isPending} className="btn-primary">Save anyway</button>
                  </>
                ) : (
                  <>
                    {unchecked > 0 && (
                      <p className="flex items-center gap-1.5 text-sm text-amber-800">
                        <TriangleAlert size={14} aria-hidden="true" />
                        {count(unchecked, 'answer')} to check
                      </p>
                    )}
                    <button type="button" onClick={() => trySave(false)} disabled={kept.length === 0 || save.isPending} className="btn-primary">
                      {save.isPending ? 'Saving…' : `Save ${count(kept.length, 'response')}`}
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
