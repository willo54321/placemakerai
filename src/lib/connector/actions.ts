import { Resolver } from 'dns/promises'
import type { Prisma, Project } from '@prisma/client'
import { prisma } from '@/lib/db'
import { logAudit } from '@/lib/audit'
import { sendSetPasswordEmail } from '@/lib/email'
import {
  accountEmailWhere,
  deriveEmailLocalPart,
  getSenderDomain,
  inboundEmailEnabled,
  isValidEmailLocalPart,
  normaliseAccountEmail,
} from '@/lib/email-identity'
import { summariseEmailEngagements } from '@/lib/engagement-ai'
import { importRepresentativesForProject } from '@/lib/import-representatives'
import { parseNotifyEmails } from '@/lib/issues'
import { autoLayerStyle } from '@/lib/layer-style'
import { HOSTINGER_IMAP_HOST, IMAP_PORT, MAX_MAILBOXES, mailProviderFromMx, type MailProvider } from '@/lib/mailbox-rules'
import { syncMailbox, testMailboxConnection } from '@/lib/mailbox-sync'
import { INVITE_TOKEN_TTL_HOURS, issuePasswordToken } from '@/lib/password-reset'
import { sealSecret, secretBoxEnabled } from '@/lib/secret-box'
import {
  ToolError,
  boundary,
  choice,
  email,
  emailList,
  flag,
  has,
  location,
  nullableText,
  number,
  onlyKeys,
  requiredText,
  text,
  type Args,
  type Boundary,
  type LocationArg,
} from './args'

// What the Claude connector's tools do. The limits are the point of the file:
//  - every tool that takes a project works only on one the connector created
//    (`Project.createdVia`), and says the same thing whether the project is
//    someone else's or doesn't exist;
//  - nothing here reads feedback, enquiries or emails, or deletes anything;
//  - every call that does or reads something is written to the audit log, as
//    the super admin who approved the connection.

export interface ToolContext {
  /** Where this server is reached — the start of every link handed back. */
  base: string
  grantId: string
  actor: { id: string; email: string; name: string | null }
  /** Throws a ToolError once `bucket` has used `max` in the window. */
  limit(scope: string, max: number, windowMs: number, bucket: string): Promise<void>
  /** Work to finish after the answer has been sent. */
  defer(task: () => Promise<unknown>): void
}

const HOUR_MS = 60 * 60 * 1000
const MAX_INVITES_PER_HOUR = 30
const MAX_PROJECTS_PER_HOUR = 20
const MAX_LAYERS = 50
/** As the web app: long enough for a normal lookup, short enough not to hold up the answer. */
const REPRESENTATIVES_WAIT_MS = 12_000

/** The fonts offered in Website settings. */
export const EMBED_FONTS = [
  'Inter',
  'Roboto',
  'Open Sans',
  'Lato',
  'Montserrat',
  'Poppins',
  'Source Sans Pro',
  'Nunito',
  'Raleway',
] as const

export const PROJECT_ROLES = ['ADMIN', 'CLIENT'] as const

function record(
  ctx: ToolContext,
  entry: { projectId?: string; action: string; targetType?: string; targetId?: string; detail?: Record<string, unknown> }
): Promise<void> {
  return logAudit({
    ...entry,
    actor: { id: ctx.actor.id, email: ctx.actor.email },
    detail: { ...entry.detail, via: 'connector' },
  })
}

/** The project a tool was asked to work on — only ever one the connector created. */
async function ownProject(ctx: ToolContext, tool: string, args: Args): Promise<Project> {
  const id = requiredText(args, 'project_id', 100)
  const project = await prisma.project.findFirst({ where: { id, createdVia: 'connector' } })
  if (!project) {
    const shown = id.slice(0, 60)
    await record(ctx, { action: 'connector.refused', detail: { tool, project: shown } })
    throw new ToolError(
      `No project with id "${shown}" that this connector created. It can only work on projects it created — use list_projects to see them.`
    )
  }
  return project
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === 'P2002'
}

// --- Describing a project --------------------------------------------------------

function projectAddress(project: Pick<Project, 'emailLocalPart'>): string | null {
  const domain = getSenderDomain()
  return project.emailLocalPart && domain ? `${project.emailLocalPart}@${domain}` : null
}

/** The snippet the Website tab gives out (EmbedCodePanel), so both read the same. */
function iframe(url: string, title: string, height: number, allow?: string): string {
  return [
    '<iframe',
    `  src="${url}"`,
    `  title="${title.replace(/"/g, '&quot;')}"`,
    '  width="100%"',
    `  height="${height}"`,
    '  loading="lazy"',
    ...(allow ? [`  allow="${allow}"`] : []),
    '  style="border: 1px solid #e5e7eb; border-radius: 8px;"',
    '></iframe>',
  ].join('\n')
}

function embeds(base: string, project: Project) {
  const off = 'Set embedding_enabled to true with update_project.'
  const pieces: Array<{ name: string; path: string; height: number; allow?: string; blocked: string | null }> = [
    { name: 'Feedback map', path: '', height: 600, allow: 'geolocation', blocked: project.embedEnabled ? null : off },
    { name: 'Enquiry form', path: '/enquiry', height: 620, blocked: project.embedEnabled ? null : off },
    { name: 'Mailing list signup', path: '/subscribe', height: 460, blocked: project.embedEnabled ? null : off },
    {
      name: 'Construction issues',
      path: '/issues',
      height: 600,
      allow: 'geolocation',
      blocked: !project.embedEnabled
        ? off
        : project.issuesEnabled
          ? null
          : 'Set issue_reporting_enabled to true with update_project.',
    },
  ]
  return pieces.map(piece => {
    const url = `${base}/embed/${project.id}${piece.path}`
    return {
      name: piece.name,
      url,
      live: piece.blocked === null,
      ...(piece.blocked ? { to_make_live: piece.blocked } : {}),
      iframe: iframe(url, piece.name, piece.height, piece.allow),
    }
  })
}

async function describe(ctx: ToolContext, project: Project) {
  const [access, awaitingPassword, mailboxes, stakeholders, layers] = await Promise.all([
    prisma.projectAccess.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'asc' },
      select: { role: true, user: { select: { id: true, name: true, email: true } } },
    }),
    // Asked as a question of its own so a password hash is never read here.
    prisma.user.findMany({
      where: { password: null, projectAccess: { some: { projectId: project.id } } },
      select: { id: true },
    }),
    prisma.projectMailbox.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'asc' },
      select: { email: true, scope: true, lastSyncAt: true, lastError: true },
    }),
    prisma.stakeholder.count({ where: { projectId: project.id } }),
    prisma.geoLayer.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' }, select: { name: true } }),
  ])
  const pending = awaitingPassword.map(user => user.id)
  const address = projectAddress(project)

  return {
    id: project.id,
    name: project.name,
    description: project.description,
    status: project.status,
    created_at: project.createdAt,
    dashboard_url: `${ctx.base}/projects/${project.id}`,
    location:
      project.latitude != null && project.longitude != null
        ? { latitude: project.latitude, longitude: project.longitude }
        : null,
    map_zoom: project.mapZoom,
    sending_address: address,
    // Only when replies and copies sent to the project address are received.
    ...(address && inboundEmailEnabled() ? { cc_logging_address: address } : {}),
    settings: {
      embedding_enabled: project.embedEnabled,
      allow_pins: project.allowPins,
      allow_drawing: project.allowDrawing,
      primary_colour: project.embedPrimaryColor,
      font: project.embedFontFamily,
      hide_street_labels: project.embedHideStreetLabels,
      satellite_default: project.embedDefaultSatellite,
      reference_only: project.embedReferenceOnly,
      issue_reporting_enabled: project.issuesEnabled,
      issue_notify_emails: parseNotifyEmails(project.issueNotifyEmails),
    },
    embeds: embeds(ctx.base, project),
    team: access.map(row => ({
      name: row.user.name,
      email: row.user.email,
      role: row.role,
      invite_pending: pending.indexOf(row.user.id) !== -1,
    })),
    connected_inboxes: mailboxes.map(mailbox => ({
      email: mailbox.email,
      emails_logged: mailbox.scope === 'all' ? 'every email' : 'emails with a stakeholder',
      last_read: mailbox.lastSyncAt,
      error: mailbox.lastError,
    })),
    stakeholders: stakeholders,
    map_layers: layers.map(layer => layer.name),
  }
}

// --- Shared pieces ---------------------------------------------------------------

async function lookupPostcode(postcode: string): Promise<{ latitude: number; longitude: number }> {
  let response: Response
  try {
    response = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`, {
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    throw new ToolError('The postcode lookup did not answer. Try again, or give a latitude and longitude instead.')
  }
  if (response.status === 404) {
    throw new ToolError(`Postcode "${postcode}" was not found. Check it, or give a latitude and longitude instead.`)
  }
  const data = response.ok ? await response.json().catch(() => null) : null
  const latitude = data?.result?.latitude
  const longitude = data?.result?.longitude
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    throw new ToolError(`Postcode "${postcode}" could not be placed on the map. Give a latitude and longitude instead.`)
  }
  return { latitude, longitude }
}

async function resolveLocation(where: LocationArg): Promise<{ latitude: number; longitude: number } | null> {
  if (where.kind === 'none') return null
  if (where.kind === 'point') return { latitude: where.latitude, longitude: where.longitude }
  return lookupPostcode(where.postcode)
}

/** Two projects with one name can't be told apart in the projects list, or by Claude. */
async function refuseDuplicateName(name: string, exceptId?: string): Promise<void> {
  const existing = await prisma.project.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true, createdVia: true },
  })
  if (!existing) return
  throw new ToolError(
    existing.createdVia === 'connector'
      ? `A project called "${name}" already exists (id ${existing.id}). Carry on with that one, or choose a different name.`
      : `A project called "${name}" already exists in Placemaker. It wasn't created by this connector, so it can't be changed from here — choose a different name, or set it up in the web app.`
  )
}

/** As the web app: "Magna Park Corby" -> magnaparkcorby, numbered when that is taken. */
async function freeLocalPart(name: string): Promise<string | null> {
  const base = deriveEmailLocalPart(name)?.slice(0, 60) ?? null
  if (!base) return null
  const clashes = await prisma.project.findMany({
    where: { emailLocalPart: { startsWith: base } },
    select: { emailLocalPart: true },
  })
  const taken = clashes.map(clash => clash.emailLocalPart)
  let candidate = base
  for (let n = 2; taken.indexOf(candidate) !== -1; n++) candidate = `${base}${n}`
  return candidate
}

function layerData(name: string, shape: Boundary) {
  const collection = shape.geojson as unknown as GeoJSON.FeatureCollection
  return {
    name,
    type: 'boundary',
    geojson: shape.geojson as unknown as Prisma.InputJsonValue,
    style: { ...autoLayerStyle(name, collection) },
    visible: true,
  }
}

type Representatives = Awaited<ReturnType<typeof importRepresentativesForProject>>

function describeRepresentatives(outcome: Representatives | 'pending' | 'failed') {
  if (outcome === 'pending') {
    return 'Still importing the MP and councillors. Check stakeholders in get_project in a minute before running import_representatives.'
  }
  if (outcome === 'failed') {
    return 'The MP and councillors could not be imported just now. Run import_representatives to try again.'
  }
  if (!outcome) {
    return 'No MP or councillors were found for this location. The import only covers the UK.'
  }
  // A bare 0 reads as "this ward has no councillors", when it usually means
  // the council's own website did not answer.
  if (outcome.councillors === 0) {
    return {
      ...outcome,
      note:
        'No councillors were found. The council’s website may not have answered, or it may be one Placemaker cannot read. ' +
        'Run import_representatives again later, or add them in the Stakeholders tab of the web app.',
    }
  }
  return outcome
}

// --- Tools -----------------------------------------------------------------------

export async function listProjects(ctx: ToolContext, args: Args) {
  onlyKeys(args, 'list_projects', [])
  const projects = await prisma.project.findMany({
    where: { createdVia: 'connector' },
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: { id: true, name: true, status: true, createdAt: true, embedEnabled: true },
  })
  await record(ctx, { action: 'connector.read', detail: { tool: 'list_projects' } })
  return {
    projects: projects.map(project => ({
      id: project.id,
      name: project.name,
      status: project.status,
      created_at: project.createdAt,
      embedding_enabled: project.embedEnabled,
      dashboard_url: `${ctx.base}/projects/${project.id}`,
    })),
  }
}

export async function getProject(ctx: ToolContext, args: Args) {
  onlyKeys(args, 'get_project', ['project_id'])
  const project = await ownProject(ctx, 'get_project', args)
  await record(ctx, { projectId: project.id, action: 'connector.read', detail: { tool: 'get_project' } })
  return describe(ctx, project)
}

export async function createProject(ctx: ToolContext, args: Args) {
  onlyKeys(args, 'create_project', [
    'name',
    'description',
    'postcode',
    'latitude',
    'longitude',
    'boundary_geojson',
    'boundary_name',
  ])
  const name = requiredText(args, 'name', 120)
  const description = text(args, 'description', 2000)
  const where = location(args)
  // Checked before anything is created: a bad boundary shouldn't leave a
  // half-made project behind.
  const shape = has(args, 'boundary_geojson') ? boundary(args.boundary_geojson) : null
  const boundaryName = text(args, 'boundary_name', 120) || 'Site boundary'

  await ctx.limit('connector-create', MAX_PROJECTS_PER_HOUR, HOUR_MS, ctx.grantId)
  await refuseDuplicateName(name)
  const point = (await resolveLocation(where)) ?? shape?.centre ?? null

  let project: (Project & { geoLayers: Array<{ id: string }> }) | null = null
  for (let attempt = 0; !project; attempt++) {
    try {
      project = await prisma.project.create({
        data: {
          name,
          description: description || null,
          latitude: point?.latitude ?? null,
          longitude: point?.longitude ?? null,
          emailLocalPart: await freeLocalPart(name),
          createdVia: 'connector',
          geoLayers: shape ? { create: layerData(boundaryName, shape) } : undefined,
        },
        include: { geoLayers: { select: { id: true } } },
      })
    } catch (err) {
      // Another project took the same sending address in the moment between
      // looking and creating: pick the next one.
      if (attempt >= 2 || !isUniqueViolation(err)) throw err
    }
  }
  const { geoLayers, ...created } = project

  await record(ctx, {
    projectId: created.id,
    action: 'project.create',
    targetType: 'Project',
    targetId: created.id,
    detail: { name },
  })
  if (shape && geoLayers[0]) {
    await record(ctx, {
      projectId: created.id,
      action: 'layer.create',
      targetType: 'GeoLayer',
      targetId: geoLayers[0].id,
      detail: { name: boundaryName, features: shape.geojson.features.length },
    })
  }

  const notes: string[] = []
  let representatives: ReturnType<typeof describeRepresentatives> | undefined
  if (point) {
    const importing: Promise<Representatives | 'failed'> = importRepresentativesForProject(created.id, {
      actor: { id: ctx.actor.id, email: ctx.actor.email },
    }).catch(err => {
      console.error('connector: representative import failed', err)
      return 'failed' as const
    })
    // Slow public APIs can't hold up the answer, but the import still finishes.
    ctx.defer(() => importing)
    representatives = describeRepresentatives(
      await Promise.race([
        importing,
        new Promise<'pending'>(resolve => setTimeout(() => resolve('pending'), REPRESENTATIVES_WAIT_MS)),
      ])
    )
  } else {
    notes.push(
      'No location was given, so the map opens on the default view and the MP and councillors were not imported. ' +
        'Set one with update_project (a postcode, or latitude and longitude), then run import_representatives.'
    )
  }
  if (!shape) notes.push('No site boundary yet. Add one with add_boundary, or upload a shapefile in the web app.')

  return {
    ...(await describe(ctx, created)),
    ...(representatives !== undefined ? { representatives_import: representatives } : {}),
    ...(notes.length ? { notes } : {}),
  }
}

export async function addBoundary(ctx: ToolContext, args: Args) {
  onlyKeys(args, 'add_boundary', ['project_id', 'name', 'geojson'])
  const project = await ownProject(ctx, 'add_boundary', args)
  const name = requiredText(args, 'name', 120)
  if (!has(args, 'geojson')) throw new ToolError('geojson is required.')
  const shape = boundary(args.geojson)

  const existing = await prisma.geoLayer.count({ where: { projectId: project.id } })
  if (existing >= MAX_LAYERS) {
    throw new ToolError(`A project can be given up to ${MAX_LAYERS} map layers through the connector. Add more in the web app.`)
  }

  const layer = await prisma.geoLayer.create({ data: { projectId: project.id, ...layerData(name, shape) } })
  // A project placed nowhere would open its map on the default view with the
  // boundary off-screen.
  const centred = project.latitude == null || project.longitude == null
  if (centred) {
    await prisma.project.update({
      where: { id: project.id },
      data: { latitude: shape.centre.latitude, longitude: shape.centre.longitude },
    })
  }
  await record(ctx, {
    projectId: project.id,
    action: 'layer.create',
    targetType: 'GeoLayer',
    targetId: layer.id,
    detail: { name, features: shape.geojson.features.length, ...(centred ? { centredProject: true } : {}) },
  })

  return {
    layer: name,
    features: shape.geojson.features.length,
    ...(centred
      ? {
          note:
            'The project had no location, so its map is now centred on this boundary. ' +
            'Run import_representatives to add the MP and councillors for it.',
        }
      : {}),
  }
}

export async function importRepresentatives(ctx: ToolContext, args: Args) {
  onlyKeys(args, 'import_representatives', ['project_id'])
  const project = await ownProject(ctx, 'import_representatives', args)
  if (project.latitude == null || project.longitude == null) {
    throw new ToolError(
      'This project has no location yet. Set one with update_project (a postcode, or latitude and longitude), then run this again.'
    )
  }
  await ctx.limit('connector-representatives', 6, 60_000, project.id)
  const summary = await importRepresentativesForProject(project.id, {
    actor: { id: ctx.actor.id, email: ctx.actor.email },
  })
  return describeRepresentatives(summary)
}

const UPDATE_FLAGS: Array<[string, keyof Prisma.ProjectUncheckedUpdateInput]> = [
  ['embedding_enabled', 'embedEnabled'],
  ['allow_pins', 'allowPins'],
  ['allow_drawing', 'allowDrawing'],
  ['hide_street_labels', 'embedHideStreetLabels'],
  ['satellite_default', 'embedDefaultSatellite'],
  ['reference_only', 'embedReferenceOnly'],
  ['issue_reporting_enabled', 'issuesEnabled'],
]

/** The part before the @; a full address is taken as long as it is on our domain. */
function sendingLocalPart(args: Args): string | undefined {
  const raw = text(args, 'sending_address', 200)
  if (raw === undefined) return undefined
  let local = raw.toLowerCase()
  const at = local.lastIndexOf('@')
  if (at !== -1) {
    const domain = getSenderDomain()
    if (!domain || local.slice(at + 1) !== domain) {
      throw new ToolError(
        domain
          ? `A project's sending address is always on ${domain}. Give just the part before the @.`
          : 'Give just the part of the sending address before the @.'
      )
    }
    local = local.slice(0, at)
  }
  if (!isValidEmailLocalPart(local)) {
    throw new ToolError(
      'sending_address may only contain lowercase letters, numbers and hyphens, and must start and end with a letter or number.'
    )
  }
  return local
}

export async function updateProject(ctx: ToolContext, args: Args) {
  onlyKeys(
    args,
    'update_project',
    [
      'project_id',
      'name',
      'description',
      'postcode',
      'latitude',
      'longitude',
      'map_zoom',
      'sending_address',
      'primary_colour',
      'font',
      'issue_notify_emails',
    ].concat(UPDATE_FLAGS.map(pair => pair[0]))
  )
  const project = await ownProject(ctx, 'update_project', args)
  const data: Prisma.ProjectUncheckedUpdateInput = {}

  const name = text(args, 'name', 120)
  if (name !== undefined) {
    if (!name) throw new ToolError('name cannot be empty.')
    await refuseDuplicateName(name, project.id)
    data.name = name
  }
  const description = nullableText(args, 'description', 2000)
  if (description !== undefined) data.description = description

  const point = await resolveLocation(location(args))
  if (point) {
    data.latitude = point.latitude
    data.longitude = point.longitude
  }
  const zoom = number(args, 'map_zoom', { min: 1, max: 20, integer: true })
  if (zoom !== undefined) data.mapZoom = zoom

  const localPart = sendingLocalPart(args)
  if (localPart !== undefined) data.emailLocalPart = localPart

  for (const [key, field] of UPDATE_FLAGS) {
    const value = flag(args, key)
    if (value !== undefined) data[field] = value
  }

  const colour = nullableText(args, 'primary_colour', 7)
  if (colour !== undefined) {
    if (colour !== null && !/^#[0-9a-fA-F]{6}$/.test(colour)) {
      throw new ToolError('primary_colour must be a hex colour such as "#306339", or null for the default.')
    }
    data.embedPrimaryColor = colour
  }
  if (has(args, 'font')) {
    data.embedFontFamily = args.font === null ? null : (choice(args, 'font', EMBED_FONTS) ?? null)
  }
  const notify = emailList(args, 'issue_notify_emails', 10)
  if (notify !== undefined) data.issueNotifyEmails = notify.length ? notify.join(', ') : null

  const fields = Object.keys(data)
  if (!fields.length) throw new ToolError('Nothing to change: give at least one setting besides project_id.')

  let updated: Project
  try {
    updated = await prisma.project.update({ where: { id: project.id }, data })
  } catch (err) {
    if (isUniqueViolation(err)) throw new ToolError('That sending address is already used by another project.')
    throw err
  }
  await record(ctx, {
    projectId: project.id,
    action: 'settings.update',
    targetType: 'Project',
    targetId: project.id,
    detail: { fields },
  })
  return describe(ctx, updated)
}

/** Email a set-password link. False when it couldn't be sent (or email isn't set up here). */
async function sendInvite(ctx: ToolContext, user: { id: string; email: string; name: string | null }): Promise<boolean> {
  try {
    const token = await issuePasswordToken(user.id, INVITE_TOKEN_TTL_HOURS)
    const result = await sendSetPasswordEmail({
      to: user.email,
      name: user.name,
      url: `${ctx.base}/set-password?token=${token}`,
      mode: 'invite',
    })
    return Boolean(result)
  } catch (err) {
    console.error('connector: invite email failed', err)
    return false
  }
}

const INVITE_NOT_SENT =
  'The invitation email could not be sent. Re-send it from Admin → Users in the web app, or run invite_person again.'

/**
 * Counted from the audit log rather than a rate limiter, because every Claude
 * conversation reaches us from the same few addresses and the count has to
 * hold across server instances: this is what stops a runaway loop emailing
 * strangers from the platform's address.
 */
async function checkInviteAllowance(ctx: ToolContext): Promise<void> {
  const recent = await prisma.auditLog.count({
    where: {
      userId: ctx.actor.id,
      action: { in: ['access.grant', 'user.invite'] },
      createdAt: { gt: new Date(Date.now() - HOUR_MS) },
      detail: { path: ['via'], equals: 'connector' },
    },
  })
  if (recent >= MAX_INVITES_PER_HOUR) {
    throw new ToolError(
      `The connector has reached its limit of ${MAX_INVITES_PER_HOUR} invitations an hour. Try again later, or invite people in the web app.`
    )
  }
}

export async function invitePerson(ctx: ToolContext, args: Args) {
  onlyKeys(args, 'invite_person', ['project_id', 'email', 'name', 'role'])
  const project = await ownProject(ctx, 'invite_person', args)
  const address = email(args, 'email')
  const name = text(args, 'name', 120) || null
  const role = choice(args, 'role', PROJECT_ROLES)
  if (!role) throw new ToolError('role is required: ADMIN (can change this project) or CLIENT (read-only).')
  await checkInviteAllowance(ctx)

  const existing = await prisma.user.findFirst({
    where: { email: accountEmailWhere(address) },
    select: { id: true, email: true, name: true, systemRole: true },
  })

  if (!existing) {
    let user: { id: string; email: string; name: string | null }
    try {
      user = await prisma.user.create({
        data: {
          email: normaliseAccountEmail(address),
          name,
          password: null,
          systemRole: 'USER',
          projectAccess: { create: { projectId: project.id, role } },
        },
        select: { id: true, email: true, name: true },
      })
    } catch (err) {
      if (isUniqueViolation(err)) throw new ToolError(`${address} was being added at the same moment. Run invite_person again.`)
      throw err
    }
    await record(ctx, {
      action: 'user.create',
      targetType: 'User',
      targetId: user.id,
      detail: { email: user.email, systemRole: 'USER' },
    })
    await record(ctx, {
      projectId: project.id,
      action: 'access.grant',
      targetType: 'User',
      targetId: user.id,
      detail: { email: user.email, role },
    })
    const sent = await sendInvite(ctx, user)
    return {
      email: user.email,
      role,
      account: 'created',
      invitation_email: sent ? 'sent' : 'not sent',
      ...(sent ? {} : { note: INVITE_NOT_SENT }),
    }
  }

  if (existing.systemRole === 'SUPER_ADMIN') {
    return {
      email: existing.email,
      account: 'already existed',
      note: 'This person is a super admin and already has full access to every project. Nothing was changed.',
    }
  }

  // This project only: whatever else the person can see is not the connector's to change.
  const key = { userId_projectId: { userId: existing.id, projectId: project.id } }
  const current = await prisma.projectAccess.findUnique({ where: key, select: { role: true } })
  if (current?.role !== role) {
    await prisma.projectAccess.upsert({
      where: key,
      create: { userId: existing.id, projectId: project.id, role },
      update: { role },
    })
    await record(ctx, {
      projectId: project.id,
      action: 'access.grant',
      targetType: 'User',
      targetId: existing.id,
      detail: { email: existing.email, role, previousRole: current?.role ?? null },
    })
  }

  // Someone invited before who never set a password gets the link again;
  // anyone who can already sign in is left alone.
  const awaitingPassword = (await prisma.user.count({ where: { id: existing.id, password: null } })) > 0
  let invitation: 'sent' | 'not sent' | 'not needed' = 'not needed'
  if (awaitingPassword) {
    invitation = (await sendInvite(ctx, existing)) ? 'sent' : 'not sent'
    await record(ctx, {
      action: 'user.invite',
      targetType: 'User',
      targetId: existing.id,
      detail: { email: existing.email },
    })
  }

  return {
    email: existing.email,
    role,
    account: 'already existed',
    access: !current ? 'added to this project' : current.role === role ? 'unchanged' : `changed from ${current.role} to ${role}`,
    invitation_email: invitation,
    ...(invitation === 'not sent' ? { note: INVITE_NOT_SENT } : {}),
    ...(invitation === 'not needed'
      ? { note: 'This person can already sign in, so no email was sent. Tell them the project is now in their list.' }
      : {}),
  }
}

type MailLookup = MailProvider | 'none' | 'unreachable'

async function mailProvider(address: string): Promise<MailLookup> {
  const domain = address.slice(address.lastIndexOf('@') + 1)
  try {
    const records = await new Resolver({ timeout: 3000, tries: 2 }).resolveMx(domain)
    return records.length ? mailProviderFromMx(records) : 'none'
  } catch (err) {
    const code = (err as { code?: string } | null)?.code
    return code === 'ENOTFOUND' || code === 'ENODATA' ? 'none' : 'unreachable'
  }
}

export async function connectInbox(ctx: ToolContext, args: Args) {
  onlyKeys(args, 'connect_inbox', ['project_id', 'email', 'password', 'hostinger_confirmed'])
  const project = await ownProject(ctx, 'connect_inbox', args)
  if (!secretBoxEnabled()) throw new ToolError('Mailbox connections are not set up on this server.')

  const address = email(args, 'email')
  // Not trimmed: a password may begin or end with a space.
  const password = args.password
  if (typeof password !== 'string' || !password || password.length > 500) {
    throw new ToolError('password is required: the password of the mailbox itself.')
  }
  const confirmed = flag(args, 'hostinger_confirmed') === true
  await ctx.limit('mailbox-connect', 10, 60_000, project.id)

  const ccAddress = inboundEmailEnabled() ? projectAddress(project) : null
  const instead = ccAddress
    ? ` Until then the team can CC or BCC ${ccAddress} on their emails and those are logged on the project.`
    : ''
  const confirm = 'If it is certainly a Hostinger mailbox, call connect_inbox again with hostinger_confirmed set to true.'
  const provider = await mailProvider(address)
  if (provider === 'google') {
    throw new ToolError(`${address} is a Gmail or Google Workspace mailbox. Those can't be connected yet.${instead}`)
  }
  if (provider === 'microsoft') {
    throw new ToolError(`${address} is a Microsoft 365 mailbox. Those can't be connected yet.${instead}`)
  }
  if (provider !== 'hostinger' && !confirmed) {
    if (provider === 'none') {
      throw new ToolError(
        `${address} can't receive email yet: its domain has no mail records. On a domain that was only just set up they can take a few hours to appear. ${confirm}`
      )
    }
    if (provider === 'unreachable') {
      throw new ToolError(`Could not look up where ${address}'s email is hosted just now. Try again in a moment. ${confirm}`)
    }
    throw new ToolError(
      `${address} doesn't look like a Hostinger mailbox, and only Hostinger mailboxes can be connected. ${confirm}${instead}`
    )
  }

  const existing = await prisma.projectMailbox.findMany({
    where: { projectId: project.id },
    select: { email: true, scope: true },
  })
  const current = existing.find(mailbox => mailbox.email === address)
  if (!current && existing.length >= MAX_MAILBOXES) {
    throw new ToolError(`A project can have up to ${MAX_MAILBOXES} mailboxes.`)
  }

  const test = await testMailboxConnection({ host: HOSTINGER_IMAP_HOST, port: IMAP_PORT, username: address, password })
  if (!test.ok) throw new ToolError(test.error)

  // A new project inbox logs every email, as the guided flow in the web app
  // does. Reconnecting keeps whatever the team has since chosen in Settings.
  const scope = current?.scope ?? 'all'
  const credentials = {
    host: HOSTINGER_IMAP_HOST,
    port: IMAP_PORT,
    username: address,
    passwordEnc: sealSecret(password),
    scope,
    lastError: null,
  }
  const mailbox = await prisma.projectMailbox.upsert({
    where: { projectId_email: { projectId: project.id, email: address } },
    create: { projectId: project.id, email: address, connectedById: ctx.actor.id, ...credentials },
    update: credentials,
    select: { id: true },
  })
  await record(ctx, {
    projectId: project.id,
    action: current ? 'mailbox.reconnect' : 'mailbox.connect',
    targetType: 'mailbox',
    targetId: mailbox.id,
    detail: { email: address, host: HOSTINGER_IMAP_HOST, scope },
  })

  ctx.defer(async () => {
    const result = await syncMailbox(mailbox.id, 90_000)
    await summariseEmailEngagements({ ids: result.pending })
  })

  return {
    email: address,
    status: current ? 'reconnected' : 'connected',
    emails_logged: scope === 'all' ? 'every email' : 'emails with a stakeholder',
    note:
      'Placemaker is now reading the inbox and sent mail; the first emails appear on the project within a few minutes. ' +
      'Everyone with access to the project can see them. Emails the team writes in the Enquiries tab are sent from ' +
      'this address, with a copy saved in its Sent folder; nothing else in the mailbox is moved, flagged or deleted.',
  }
}
