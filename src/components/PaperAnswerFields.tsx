'use client'

import { Check, TriangleAlert } from 'lucide-react'
import { fieldKey, matrixRowKey, specifyKey, type FormFieldDef } from '@/lib/form-fields'

// One paper form's answers, laid out as the form's own questions so they can
// be checked against the scan and corrected. Values are kept in the shapes a
// response stores (see form-fields.ts).

interface Props {
  fields: FormFieldDef[]
  data: Record<string, unknown>
  /** Answer keys the reader was not sure of. */
  unsure: string[]
  /** Answer key → new value; `undefined` clears the answer. */
  onChange: (changes: Record<string, unknown>) => void
  /** The reviewer has checked these answers against the paper. */
  onChecked: (keys: string[]) => void
}

const pill = (on: boolean) =>
  `text-sm px-3 py-1 rounded-full border text-left transition-colors ${
    on ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
  }`

export function PaperAnswerFields({ fields, data, unsure, onChange, onChecked }: Props) {
  const text = (key: string) => (typeof data[key] === 'string' || typeof data[key] === 'number' ? String(data[key]) : '')

  /** A question's frame: outlined while any of its answers is still to be checked. */
  const question = (id: string, label: string, keys: string[], body: React.ReactNode) => {
    const flagged = keys.some(k => unsure.includes(k))
    return (
      <div key={id} className={`rounded-xl px-3 py-2.5 ${flagged ? 'bg-amber-50 ring-1 ring-amber-300' : ''}`}>
        <div className="flex items-start justify-between gap-3 mb-1.5">
          <p className="text-sm font-medium text-slate-800">{label}</p>
          {flagged && (
            <span className="flex items-center gap-2 flex-shrink-0">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                <TriangleAlert size={12} aria-hidden="true" />
                Check this
              </span>
              <button
                type="button"
                onClick={() => onChecked(keys)}
                className="inline-flex items-center gap-1 text-xs text-slate-700 px-2 py-1 bg-white hover:bg-slate-50 rounded-lg border border-slate-200"
              >
                <Check size={12} aria-hidden="true" />
                Looks right
              </button>
            </span>
          )}
        </div>
        {body}
      </div>
    )
  }

  /** The "please specify" box of an option: shown while the option is chosen, or while it still holds text. */
  const specifyBox = (field: FormFieldDef, option: string, chosen: boolean) => {
    const key = specifyKey(field, option)
    if (!chosen && !text(key)) return null
    return (
      <input
        key={key}
        type="text"
        aria-label={`${option} — details`}
        value={text(key)}
        onChange={e => onChange({ [key]: e.target.value || undefined })}
        className="input mt-2"
      />
    )
  }

  /** One-choice pills; choosing the selected option again clears the answer. */
  const single = (key: string, options: string[], label: string) => (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map(o => {
        const on = data[key] === o
        return (
          <button key={o} type="button" aria-pressed={on} onClick={() => onChange({ [key]: on ? undefined : o })} className={pill(on)}>
            {o}
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="space-y-2">
      {fields.map((field, i) => {
        const key = fieldKey(field)
        const options = field.options ?? []
        const specifyKeys = (field.specify ?? []).filter(o => options.includes(o)).map(o => specifyKey(field, o))

        if (field.type === 'heading') {
          if (!field.label) return null
          return <h3 key={`heading-${i}`} className="text-xs font-semibold uppercase tracking-wide text-slate-500 px-3 pt-4">{field.label}</h3>
        }

        if (field.type === 'matrix') {
          return (
            <div key={`${key}-${i}`}>
              <p className="text-sm font-medium text-slate-800 px-3 pt-2">{field.label}</p>
              {(field.rows ?? []).map((row, r) => {
                const rowKey = matrixRowKey(field, r)
                return question(rowKey, row, [rowKey], single(rowKey, options, `${field.label} — ${row}`))
              })}
            </div>
          )
        }

        if (field.type === 'subscribe') {
          return question(`${key}-${i}`, field.label, [key], (
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="mt-0.5 rounded border-slate-300"
                checked={data[key] === true}
                onChange={e => onChange({ [key]: e.target.checked ? true : undefined })}
              />
              {options[0] || 'I would like to receive updates about this project.'}
            </label>
          ))
        }

        if (field.type === 'rating') {
          return question(`${key}-${i}`, field.label, [key], (
            <div className="flex gap-2" role="group" aria-label={field.label}>
              {[1, 2, 3, 4, 5].map(n => {
                const on = Number(data[key]) === n
                return (
                  <button key={n} type="button" aria-pressed={on} onClick={() => onChange({ [key]: on ? undefined : n })} className={pill(on)}>
                    {n}
                  </button>
                )
              })}
            </div>
          ))
        }

        if ((field.type === 'radio' || field.type === 'select') && options.length > 0) {
          return question(`${key}-${i}`, field.label, [key, ...specifyKeys], (
            <>
              <div className="flex flex-wrap gap-2" role="group" aria-label={field.label}>
                {options.map(o => {
                  const on = data[key] === o
                  return (
                    <button
                      key={o}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        // A detail box belongs to its option: changing the choice empties the others.
                        const cleared: Record<string, unknown> = {}
                        for (const other of field.specify ?? []) if (on || other !== o) cleared[specifyKey(field, other)] = undefined
                        onChange({ ...cleared, [key]: on ? undefined : o })
                      }}
                      className={pill(on)}
                    >
                      {o}
                    </button>
                  )
                })}
              </div>
              {(field.specify ?? []).filter(o => options.includes(o)).map(o => specifyBox(field, o, data[key] === o))}
            </>
          ))
        }

        if (field.type === 'checkbox' && options.length > 0) {
          const current = Array.isArray(data[key]) ? (data[key] as unknown[]).map(String) : []
          return question(`${key}-${i}`, field.label, [key, ...specifyKeys], (
            <>
              <div className="flex flex-wrap gap-2" role="group" aria-label={field.label}>
                {options.map(o => {
                  const on = current.includes(o)
                  return (
                    <button
                      key={o}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        // Kept in the form's option order, as an online response stores them.
                        const next = options.filter(x => (x === o ? !on : current.includes(x)))
                        const changes: Record<string, unknown> = { [key]: next.length ? next : undefined }
                        if (on && field.specify?.includes(o)) changes[specifyKey(field, o)] = undefined
                        onChange(changes)
                      }}
                      className={pill(on)}
                    >
                      {o}
                    </button>
                  )
                })}
              </div>
              {(field.specify ?? []).filter(o => options.includes(o)).map(o => specifyBox(field, o, current.includes(o)))}
            </>
          ))
        }

        if (field.type === 'textarea') {
          const value = text(key)
          return question(`${key}-${i}`, field.label, [key], (
            <textarea
              aria-label={field.label}
              value={value}
              onChange={e => onChange({ [key]: e.target.value || undefined })}
              rows={Math.min(12, Math.max(3, value.split('\n').length + Math.floor(value.length / 70)))}
              className="input"
            />
          ))
        }

        return question(`${key}-${i}`, field.label, [key], (
          <input
            type="text"
            inputMode={field.type === 'number' ? 'decimal' : field.type === 'email' ? 'email' : undefined}
            aria-label={field.label}
            value={text(key)}
            onChange={e => onChange({ [key]: e.target.value || undefined })}
            className="input"
          />
        ))
      })}
    </div>
  )
}
