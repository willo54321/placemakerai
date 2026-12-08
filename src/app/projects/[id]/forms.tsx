'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, X, Eye, Copy, FileText, Check, GripVertical, List, ScanLine, ScanText } from 'lucide-react'
import { useState, useRef, useEffect } from 'react'
import { toast } from 'sonner'
import { useProjectPermissions } from '@/hooks/usePermissions'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CHOICE_TYPES, FIELD_TYPES } from '@/lib/form-fields'
import { PaperResponsesModal } from '@/components/PaperResponsesModal'

/** A picked file's bytes as base64 (without the data-URL prefix). */
const fileToBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(new Error('Could not read the file'))
    reader.readAsDataURL(file)
  })

interface FeedbackResponse {
  id: string
  data: Record<string, any>
  submittedAt: string
}

interface FeedbackForm {
  id: string
  name: string
  fields: any[]
  active: boolean
  _count: { responses: number }
  responses?: FeedbackResponse[]
}

const splitList = (text: string) => text.split(',').map((s: string) => s.trim()).filter(Boolean)

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((s, i) => s === b[i])

/**
 * Comma-separated list editor. The typed text is held verbatim — joining the
 * parsed array back into the input ate every comma and trailing space as it
 * was typed — while the parent still gets the parsed list on each keystroke.
 */
function ListInput({
  id,
  placeholder,
  value,
  onChange,
}: {
  id: string
  placeholder: string
  value: string[]
  onChange: (list: string[]) => void
}) {
  const [sync, setSync] = useState(() => ({ text: value.join(', '), list: value }))

  // Re-fill only when the list changed somewhere else (AI prefill, reset),
  // never while the difference is just punctuation the user is still typing.
  if (!sameList(sync.list, value)) setSync({ text: value.join(', '), list: value })

  return (
    <input
      id={id}
      type="text"
      placeholder={placeholder}
      value={sync.text}
      onChange={e => {
        const list = splitList(e.target.value)
        setSync({ text: e.target.value, list })
        onChange(list)
      }}
      className="input"
    />
  )
}

export function FormsTab({
  projectId,
  forms,
  focusResponse,
  onFocusHandled,
  guideModalOpen,
  isAdmin,
}: {
  projectId: string
  forms: FeedbackForm[]
  focusResponse?: { formId: string; responseId: string } | null
  onFocusHandled?: () => void
  /** Driven by guide walkthroughs: open/close the Create Form modal */
  guideModalOpen?: boolean | null
  /** Project ADMIN (or super admin) — the API accepts form writes from both. */
  isAdmin?: boolean
}) {
  const queryClient = useQueryClient()
  const { canManageForms } = useProjectPermissions(undefined, isAdmin)
  const [showForm, setShowForm] = useState(false)
  const [formName, setFormName] = useState('')
  const [fields, setFields] = useState<any[]>([])
  const [viewingForm, setViewingForm] = useState<FeedbackForm | null>(null)
  const [paperForm, setPaperForm] = useState<FeedbackForm | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Read an uploaded paper form with AI, then open the builder pre-filled so the
  // admin can check and edit the fields before saving. Nothing is stored until
  // they click Create.
  const readForm = useMutation({
    mutationFn: async (file: File) => {
      const base64 = await fileToBase64(file)
      const res = await fetch(`/api/projects/${projectId}/forms/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base64, mediaType: file.type }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || 'Could not read that form')
      return res.json() as Promise<{ name: string; fields: any[] }>
    },
    onSuccess: data => {
      setFormName(data.name || '')
      setFields(data.fields || [])
      setShowForm(true)
      toast.success('Form read from your upload — check the fields before saving')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // let the same file be picked again
    if (file) readForm.mutate(file)
  }

  useEffect(() => {
    if (guideModalOpen === true) setShowForm(true)
    if (guideModalOpen === false) setShowForm(false)
  }, [guideModalOpen])

  // Deep link from the activity feed: a form response opens on its form's results page.
  const router = useRouter()
  useEffect(() => {
    if (!focusResponse) return
    onFocusHandled?.()
    router.push(`/projects/${projectId}/forms/${focusResponse.formId}?response=${focusResponse.responseId}`)
  }, [focusResponse, onFocusHandled, projectId, router])

  // Focus name input when form opens
  useEffect(() => {
    if (showForm && nameInputRef.current) {
      nameInputRef.current.focus()
    }
  }, [showForm])

  const createForm = useMutation({
    mutationFn: (data: { name: string; fields: any[] }) =>
      fetch(`/api/projects/${projectId}/forms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      setShowForm(false)
      setFormName('')
      setFields([])
    },
  })

  const deleteForm = useMutation({
    mutationFn: (id: string) =>
      fetch(`/api/projects/${projectId}/forms/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      setDeleteConfirm(null)
    },
  })

  const addField = () => {
    // Updater form, and an id stepped past the existing ones: two clicks in the
    // same tick would otherwise drop one field and share a Date.now() id.
    setFields(prev => [
      ...prev,
      {
        id: Math.max(Date.now(), ...prev.map(f => Number(f.id) + 1 || 0)),
        type: 'text',
        label: '',
        required: false,
        options: [],
      },
    ])
  }

  const updateField = (id: number, updates: any) => {
    setFields(fields.map(f => (f.id === id ? { ...f, ...updates } : f)))
  }

  const removeField = (id: number) => {
    setFields(fields.filter(f => f.id !== id))
  }

  const copyFormLink = (formId: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/forms/${formId}`)
    setCopiedId(formId)
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (formName && fields.length > 0) {
      createForm.mutate({ name: formName, fields })
    }
  }

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Feedback Forms</h2>
        </div>
        {canManageForms && (
          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
              onChange={onPickFile}
              className="sr-only"
              aria-hidden="true"
              tabIndex={-1}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={readForm.isPending}
              className="btn-secondary"
              title="Upload a photo, scan or PDF of a paper form and turn it into an online form"
            >
              {readForm.isPending ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Reading form…
                </>
              ) : (
                <>
                  <ScanLine size={18} aria-hidden="true" />
                  Scan paper form
                </>
              )}
            </button>
            <button
              onClick={() => setShowForm(true)}
              className="btn-primary"
              aria-haspopup="dialog"
              data-tour="create-form"
            >
              <Plus size={18} aria-hidden="true" />
              Create Form
            </button>
          </div>
        )}
      </div>

      {/* Create form modal */}
      {showForm && (
        <>
          <div
            className="modal-overlay"
            onClick={() => setShowForm(false)}
            aria-hidden="true"
          />
          <div
            className="modal"
            role="dialog"
            aria-labelledby="create-form-title"
            aria-modal="true"
          >
            <div className="modal-content p-6 max-w-2xl" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-6">
                <h3 id="create-form-title" className="text-lg font-semibold text-slate-900">
                  Create Feedback Form
                </h3>
                <button
                  onClick={() => setShowForm(false)}
                  className="btn-icon"
                  aria-label="Close dialog"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleSubmit}>
                <div className="mb-6">
                  <label htmlFor="form-name" className="label label-required">
                    Form Name
                  </label>
                  <input
                    ref={nameInputRef}
                    id="form-name"
                    type="text"
                    value={formName}
                    onChange={e => setFormName(e.target.value)}
                    className="input"
                    placeholder="e.g., Project Feedback Survey"
                    required
                    aria-required="true"
                  />
                </div>

                {/* Fields */}
                <div className="mb-4">
                  <label className="label">Form Fields</label>
                  <div className="space-y-3">
                    {fields.map((field, index) => (
                      <div key={field.id} className="card p-4 bg-slate-50 border-slate-200">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <GripVertical size={16} className="text-slate-400" aria-hidden="true" />
                            <span className="text-sm font-medium text-slate-600">Field {index + 1}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeField(field.id)}
                            className="btn-icon hover:text-red-600"
                            aria-label={`Remove field ${index + 1}`}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label htmlFor={`field-label-${field.id}`} className="sr-only">
                              Field label
                            </label>
                            <input
                              id={`field-label-${field.id}`}
                              type="text"
                              placeholder="Field label"
                              value={field.label}
                              onChange={e => updateField(field.id, { label: e.target.value })}
                              className="input"
                            />
                          </div>
                          <div>
                            <label htmlFor={`field-type-${field.id}`} className="sr-only">
                              Field type
                            </label>
                            <select
                              id={`field-type-${field.id}`}
                              value={field.type}
                              onChange={e => updateField(field.id, { type: e.target.value })}
                              className="input"
                            >
                              {FIELD_TYPES.map(t => (
                                <option key={t.value} value={t.value}>{t.label}</option>
                              ))}
                            </select>
                          </div>
                          <div className="flex items-center">
                            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={field.required}
                                onChange={e => updateField(field.id, { required: e.target.checked })}
                                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                              />
                              Required field
                            </label>
                          </div>
                        </div>
                        <div className="mt-3">
                          <label htmlFor={`field-description-${field.id}`} className="sr-only">
                            {field.type === 'heading' ? 'Text' : 'Help text'}
                          </label>
                          <textarea
                            id={`field-description-${field.id}`}
                            placeholder={field.type === 'heading' ? 'Text shown under the heading (optional)' : 'Help text shown under the question (optional)'}
                            value={field.description || ''}
                            onChange={e => updateField(field.id, { description: e.target.value })}
                            className="input"
                            rows={2}
                          />
                        </div>
                        {field.type === 'matrix' && (
                          <div className="mt-3">
                            <label htmlFor={`field-rows-${field.id}`} className="sr-only">
                              Rows
                            </label>
                            <ListInput
                              id={`field-rows-${field.id}`}
                              placeholder="Rows (comma separated)"
                              value={field.rows || []}
                              onChange={rows => updateField(field.id, { rows })}
                            />
                            <p className="helper-text">One row per item to rate, separated by commas</p>
                          </div>
                        )}
                        {[...CHOICE_TYPES, 'matrix'].includes(field.type) && (
                          <div className="mt-3">
                            <label htmlFor={`field-options-${field.id}`} className="sr-only">
                              Options
                            </label>
                            <ListInput
                              id={`field-options-${field.id}`}
                              placeholder="Options (comma separated)"
                              value={field.options || []}
                              onChange={options => updateField(field.id, { options })}
                            />
                            <p className="helper-text">Enter options separated by commas</p>
                          </div>
                        )}
                        {['radio', 'checkbox'].includes(field.type) && (
                          <div className="mt-3">
                            <label htmlFor={`field-specify-${field.id}`} className="sr-only">
                              Options that ask for details
                            </label>
                            <ListInput
                              id={`field-specify-${field.id}`}
                              placeholder="Options that ask for details, e.g. Other – please specify"
                              value={field.specify || []}
                              onChange={specify => updateField(field.id, { specify })}
                            />
                            <p className="helper-text">Choosing one of these options opens a text box; must match an option exactly</p>
                          </div>
                        )}
                        {field.type === 'subscribe' && (
                          <div className="mt-3">
                            <label htmlFor={`field-optin-${field.id}`} className="sr-only">
                              Checkbox wording
                            </label>
                            <input
                              id={`field-optin-${field.id}`}
                              type="text"
                              placeholder="Checkbox wording, e.g. I would like to receive updates about the proposals"
                              value={field.options?.[0] || ''}
                              onChange={e => updateField(field.id, { options: e.target.value ? [e.target.value] : [] })}
                              className="input"
                            />
                            <p className="helper-text">Ticked responses join the mailing list using the form&apos;s email field</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={addField}
                  data-tour="add-field"
                  className="w-full p-3 border-2 border-dashed border-slate-300 rounded-lg text-slate-600 hover:border-slate-400 hover:bg-slate-50 transition-colors mb-6"
                >
                  <Plus size={18} className="inline mr-2" aria-hidden="true" />
                  Add Field
                </button>

                <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!formName || fields.length === 0 || createForm.isPending}
                    data-tour="save-form"
                    className="btn-primary"
                  >
                    {createForm.isPending ? (
                      <>
                        <span className="spinner" aria-hidden="true" />
                        Creating...
                      </>
                    ) : (
                      'Create Form'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </>
      )}

      {/* Empty state */}
      {forms.length === 0 ? (
        <div className="card p-12 text-center">
          <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <FileText className="w-8 h-8 text-slate-400" aria-hidden="true" />
          </div>
          <h3 className="text-lg font-medium text-slate-900 mb-2">No forms yet</h3>
          <p className="text-slate-600 mb-6 max-w-sm mx-auto">
            Create feedback forms to collect responses from stakeholders and community members.
          </p>
          <button
            onClick={() => setShowForm(true)}
            className="btn-primary"
          >
            <Plus size={18} aria-hidden="true" />
            Create First Form
          </button>
        </div>
      ) : (
        /* Forms grid */
        <div className="grid gap-4 md:grid-cols-2" role="list">
          {forms.map(form => (
            <article key={form.id} className="card-hover p-5" role="listitem">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="font-medium text-slate-900">{form.name}</h3>
                  <p className="text-sm text-slate-500 mt-1">
                    {form.fields?.length || 0} fields · {form._count?.responses || 0} responses
                  </p>
                </div>
                <span className={form.active ? 'badge-green' : 'badge-gray'}>
                  {form.active ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap pt-3 border-t border-slate-100">
                {(form._count?.responses || 0) > 0 && (
                  <Link
                    href={`/projects/${projectId}/forms/${form.id}`}
                    className="btn-ghost text-sm py-1.5 text-blue-600"
                    aria-label={`View results for ${form.name}`}
                  >
                    <List size={16} aria-hidden="true" />
                    Results
                  </Link>
                )}
                <button
                  onClick={() => setViewingForm(form)}
                  className="btn-ghost text-sm py-1.5"
                  aria-label={`Preview ${form.name}`}
                >
                  <Eye size={16} aria-hidden="true" />
                  Preview
                </button>
                <button
                  onClick={() => copyFormLink(form.id)}
                  data-tour="form-copy-link"
                  className="btn-ghost text-sm py-1.5"
                  aria-label={`Copy link for ${form.name}`}
                >
                  {copiedId === form.id ? (
                    <>
                      <Check size={16} className="text-green-600" aria-hidden="true" />
                      <span className="text-green-600">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={16} aria-hidden="true" />
                      Copy Link
                    </>
                  )}
                </button>
                {canManageForms && (form.fields?.length || 0) > 0 && (
                  <button
                    onClick={() => setPaperForm(form)}
                    className="btn-ghost text-sm py-1.5"
                    aria-label={`Add paper responses to ${form.name}`}
                  >
                    <ScanText size={16} aria-hidden="true" />
                    Add paper responses
                  </button>
                )}
                <div className="ml-auto">
                  {deleteConfirm === form.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => deleteForm.mutate(form.id)}
                        className="text-xs px-2 py-1 bg-red-600 text-white rounded hover:bg-red-700 transition-colors"
                        aria-label={`Confirm delete ${form.name}`}
                      >
                        Delete
                      </button>
                      <button
                        onClick={() => setDeleteConfirm(null)}
                        className="text-xs px-2 py-1 bg-slate-200 text-slate-700 rounded hover:bg-slate-300 transition-colors"
                        aria-label="Cancel delete"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDeleteConfirm(form.id)}
                      className="btn-icon hover:text-red-600"
                      aria-label={`Delete ${form.name}`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {paperForm && (
        <PaperResponsesModal
          projectId={projectId}
          formId={paperForm.id}
          formName={paperForm.name}
          fields={paperForm.fields}
          onClose={() => setPaperForm(null)}
        />
      )}

      {/* Form Preview Modal */}
      {viewingForm && (
        <>
          <div
            className="modal-overlay"
            onClick={() => setViewingForm(null)}
            aria-hidden="true"
          />
          <div
            className="modal"
            role="dialog"
            aria-labelledby="preview-form-title"
            aria-modal="true"
          >
            <div className="modal-content p-6" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-6">
                <h3 id="preview-form-title" className="text-lg font-semibold text-slate-900">
                  {viewingForm.name}
                </h3>
                <button
                  onClick={() => setViewingForm(null)}
                  className="btn-icon"
                  aria-label="Close preview"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>

              <p className="text-sm text-slate-500 mb-4">Form preview (disabled)</p>

              <div className="space-y-4">
                {viewingForm.fields?.map((field: any, i: number) => field.type === 'heading' ? (
                  <div key={i} className={i > 0 ? 'pt-4 border-t border-slate-200' : ''}>
                    {field.label && <h4 className="font-semibold text-slate-900">{field.label}</h4>}
                    {field.description && <p className="text-sm text-slate-600 whitespace-pre-line mt-1">{field.description}</p>}
                  </div>
                ) : (
                  <div key={i}>
                    <label className="label">
                      {field.label}
                      {field.required && <span className="text-red-500 ml-1">*</span>}
                    </label>
                    {field.description && <p className="text-sm text-slate-500 whitespace-pre-line mb-2">{field.description}</p>}
                    {field.type === 'matrix' ? (
                      <div className="space-y-2">
                        {field.rows?.map((row: string) => (
                          <div key={row} className="text-sm text-slate-700">
                            <span className="block mb-1">{row}</span>
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              {field.options?.map((o: string) => (
                                <label key={o} className="flex items-center gap-1.5">
                                  <input type="radio" disabled className="w-4 h-4 border-slate-300" aria-disabled="true" />
                                  {o}
                                </label>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : field.type === 'subscribe' ? (
                      <label className="flex items-center gap-2 text-sm text-slate-700">
                        <input type="checkbox" disabled className="w-4 h-4 rounded border-slate-300" aria-disabled="true" />
                        {field.options?.[0] || 'I would like to receive updates about this project.'}
                      </label>
                    ) : field.type === 'textarea' ? (
                      <textarea className="input" rows={3} disabled aria-disabled="true" />
                    ) : field.type === 'select' ? (
                      <select className="input" disabled aria-disabled="true">
                        <option>Select an option...</option>
                        {field.options?.map((o: string) => <option key={o}>{o}</option>)}
                      </select>
                    ) : field.type === 'radio' ? (
                      <div className="space-y-2" role="radiogroup" aria-label={field.label}>
                        {field.options?.map((o: string) => (
                          <label key={o} className="flex items-center gap-2 text-sm text-slate-700">
                            <input
                              type="radio"
                              disabled
                              className="w-4 h-4 border-slate-300 text-blue-600"
                              aria-disabled="true"
                            />
                            {o}
                          </label>
                        ))}
                      </div>
                    ) : field.type === 'checkbox' ? (
                      <div className="space-y-2" role="group" aria-label={field.label}>
                        {field.options?.map((o: string) => (
                          <label key={o} className="flex items-center gap-2 text-sm text-slate-700">
                            <input
                              type="checkbox"
                              disabled
                              className="w-4 h-4 rounded border-slate-300 text-blue-600"
                              aria-disabled="true"
                            />
                            {o}
                          </label>
                        ))}
                      </div>
                    ) : field.type === 'rating' ? (
                      <div className="flex gap-2" role="radiogroup" aria-label={`${field.label} rating`}>
                        {[1, 2, 3, 4, 5].map(n => (
                          <button
                            key={n}
                            className="w-10 h-10 border border-slate-300 rounded-lg text-slate-600 cursor-not-allowed"
                            disabled
                            aria-disabled="true"
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <input type={field.type} className="input" disabled aria-disabled="true" />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-slate-200">
                <button
                  onClick={() => copyFormLink(viewingForm.id)}
                  className="btn-secondary"
                >
                  <Copy size={16} aria-hidden="true" />
                  Copy Link
                </button>
                <button
                  onClick={() => setViewingForm(null)}
                  className="btn-primary"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        </>
      )}

    </div>
  )
}
