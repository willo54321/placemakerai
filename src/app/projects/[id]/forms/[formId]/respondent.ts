import type { FormFieldDef } from '@/lib/form-fields'

/** A "name" question about the respondent, not about their organisation or their street. */
const PERSON_NAME = /\bnames?\b/i
const NOT_PERSON_NAME = /organisation|organization|company|business|employer|group|school|street|road|site|project|development|scheme/i
const EMAIL_LABEL = /e-?mail/i

export interface Respondent {
  name?: string
  email?: string
  /** The answer keys name/email came from, so a card can avoid repeating them. */
  keys: string[]
}

const asText = (value: unknown) =>
  typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''

/**
 * Who answered, resolved through the form's own field definitions: Placemaker
 * forms key answers by field id, so the fixed `data.name` / `data.email` keys
 * only ever match external submissions. Matrix and specify answers are skipped
 * for free — only plain text/email fields can carry a name or an address.
 */
export function findRespondent(fields: FormFieldDef[], data: Record<string, unknown>): Respondent {
  const keys: string[] = []
  let name: string | undefined
  let email: string | undefined

  for (const field of fields ?? []) {
    if (name && email) break
    const key = [field.id != null ? String(field.id) : field.label, field.label].find(k => asText(data[k]))
    if (!key) continue
    const value = asText(data[key])
    const isEmail = field.type === 'email' || (field.type === 'text' && EMAIL_LABEL.test(field.label))
    if (!email && isEmail && value.includes('@')) {
      email = value
      keys.push(key)
    } else if (
      !name && (field.type === 'text' || field.type === 'textarea')
      && PERSON_NAME.test(field.label) && !NOT_PERSON_NAME.test(field.label)
    ) {
      name = value
      keys.push(key)
    }
  }

  // External submissions post plain keys with no matching field definition.
  if (!name) {
    const key = ['name', 'Name', 'fullName', 'full_name'].find(k => asText(data[k]))
    if (key) {
      name = asText(data[key])
      keys.push(key)
    }
  }
  if (!email) {
    const key = ['email', 'Email', 'emailAddress'].find(k => asText(data[k]))
    if (key) {
      email = asText(data[key])
      keys.push(key)
    }
  }

  return { name, email, keys }
}
