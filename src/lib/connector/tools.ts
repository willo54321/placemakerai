import { ToolError, type Args } from './args'
import {
  EMBED_FONTS,
  PROJECT_ROLES,
  addBoundary,
  connectInbox,
  createProject,
  getProject,
  importRepresentatives,
  invitePerson,
  listProjects,
  updateProject,
  type ToolContext,
} from './actions'
import { toolError, toolResult, type McpHost, type ToolDefinition } from './protocol'

// The tools the Claude connector offers, as Claude sees them. What each one
// does is in ./actions; the descriptions here are written for Claude to read.

const INSTRUCTIONS =
  'Placemaker is a public consultation platform for planning projects. This connector sets up a new ' +
  'consultation project: create it, place it on the map, set how its embeds look, invite the team, connect the ' +
  "project's shared inbox, and fetch the embed codes for the client's website. It only works on projects it " +
  'created itself. It cannot read feedback, enquiries or emails, and it cannot delete anything — those are done ' +
  "in the Placemaker web app. Every call is recorded in Placemaker's audit log under the person who connected it."

const PROJECT_ID = {
  type: 'string',
  description: 'The id of a project this connector created, from create_project or list_projects.',
}

const LOCATION = {
  postcode: {
    type: 'string',
    description: 'A full UK postcode for the site, such as "BN1 8TA". Give this or latitude and longitude, not both.',
  },
  latitude: { type: 'number', minimum: -90, maximum: 90, description: 'Latitude of the site (WGS84). Give with longitude.' },
  longitude: { type: 'number', minimum: -180, maximum: 180, description: 'Longitude of the site (WGS84). Give with latitude.' },
}

const GEOJSON =
  'GeoJSON in longitude/latitude (WGS84, EPSG:4326): a FeatureCollection, a Feature or a geometry. ' +
  'British National Grid eastings and northings are refused — convert them first.'

const TOOLS: ToolDefinition[] = [
  {
    name: 'list_projects',
    title: 'List projects',
    description:
      'List the projects this connector has created, newest first. Projects made in the Placemaker web app are not ' +
      'listed and cannot be changed from here.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_project',
    title: 'Get project',
    description:
      "Read a project's set-up: its settings, location, sending address, team, connected inboxes, map layers, how " +
      "many stakeholders are in its register, and the embed codes (iframe snippets) for the client's website. " +
      'Super admins see every project and are not listed in the team. It returns no feedback, enquiries or emails.',
    inputSchema: { type: 'object', properties: { project_id: PROJECT_ID }, required: ['project_id'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'create_project',
    title: 'Create project',
    description:
      'Create a new consultation project. Check the name with the user first: it is shown to the public on emails ' +
      'and to the team everywhere, and a second project cannot take the same name. Give a postcode or a latitude ' +
      'and longitude so the map opens on the site; with a location, the local MP and councillors are imported into ' +
      'the stakeholder register (UK only). A site boundary can be given now or added later with add_boundary. ' +
      'The project is created with embedding switched off — switch it on with update_project when the client is ' +
      'ready to put the embeds on their website. Returns the same description as get_project.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 120, description: 'The project name, such as "Mill Lane Gardens".' },
        description: { type: 'string', maxLength: 2000, description: 'A short description of the proposals.' },
        ...LOCATION,
        boundary_geojson: { type: 'object', description: `The site boundary. ${GEOJSON}` },
        boundary_name: { type: 'string', maxLength: 120, description: 'What to call the boundary layer. Defaults to "Site boundary".' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'add_boundary',
    title: 'Add map boundary',
    description:
      "Add a boundary or other outline to the project's map as a new layer, styled automatically (a red line " +
      'boundary is drawn as an unfilled red outline). If the project has no location yet, its map is centred on ' +
      'the boundary. Layers cannot be changed or removed from here; shapefiles and PDFs are uploaded in the web app.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: PROJECT_ID,
        name: { type: 'string', maxLength: 120, description: 'The layer name shown in the map key, such as "Site boundary".' },
        geojson: { type: 'object', description: GEOJSON },
      },
      required: ['project_id', 'name', 'geojson'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'import_representatives',
    title: 'Import MP and councillors',
    description:
      "Add the local MP and ward councillors for the project's location to its stakeholder register (UK only). " +
      'create_project already does this when it is given a location, so this is for a project that was placed ' +
      'afterwards, or when that import did not finish. People already in the register are skipped.',
    inputSchema: { type: 'object', properties: { project_id: PROJECT_ID }, required: ['project_id'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: 'update_project',
    title: 'Update project settings',
    description:
      'Change a project: its name, description, location, the address its emails are sent from, and how its ' +
      "public embeds look and behave. Only the settings given are changed. Embeds do not load on the client's " +
      'website until embedding_enabled is true. The project cannot be closed, archived or deleted from here, and ' +
      'the client logo is uploaded in the web app. Returns the same description as get_project.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: PROJECT_ID,
        name: { type: 'string', maxLength: 120 },
        description: { type: ['string', 'null'], maxLength: 2000, description: 'Null clears it.' },
        ...LOCATION,
        map_zoom: { type: 'integer', minimum: 1, maximum: 20, description: 'How far in the map opens. 10 is the default; 15 to 17 suits a single site.' },
        sending_address: {
          type: 'string',
          description:
            "The part before the @ of the address the project's emails are sent from, such as \"milllanegardens\". " +
            'Lowercase letters, numbers and hyphens. The domain is fixed.',
        },
        embedding_enabled: { type: 'boolean', description: "Whether the map, enquiry form and other embeds load on the client's website." },
        allow_pins: { type: 'boolean', description: 'Whether visitors can drop comment pins on the map.' },
        allow_drawing: { type: 'boolean', description: 'Whether visitors can draw lines and areas on the map.' },
        primary_colour: { type: ['string', 'null'], description: 'The brand colour of the embeds as a hex code, such as "#306339". Null for the default.' },
        font: { type: ['string', 'null'], enum: [...EMBED_FONTS, null], description: 'The font of the embeds. Null for the default.' },
        hide_street_labels: { type: 'boolean', description: 'Hide street names on the map.' },
        satellite_default: { type: 'boolean', description: 'Open the map on satellite imagery.' },
        reference_only: { type: 'boolean', description: 'Show the map for reference only, with no way to leave feedback.' },
        issue_reporting_enabled: {
          type: 'boolean',
          description: 'Switch on the construction issues embed, where residents report noise, dust, traffic and similar problems.',
        },
        issue_notify_emails: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 10,
          description: 'Who is emailed each new construction issue report, such as the site manager. An empty list clears it.',
        },
      },
      required: ['project_id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'invite_person',
    title: 'Invite a person',
    description:
      'Give someone access to the project and, if they have no Placemaker account yet, create one and email them ' +
      'an invitation to set a password. This sends a real email from Placemaker, so confirm the address and the ' +
      'role with the user first. ADMIN can change the project and reply to enquiries; CLIENT can read everything ' +
      'in the project but change nothing. Calling it again for the same person changes their role on this ' +
      'project. Access cannot be removed from here.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: PROJECT_ID,
        email: { type: 'string', description: "The person's email address." },
        name: { type: 'string', maxLength: 120, description: "The person's name, used in the invitation." },
        role: { type: 'string', enum: [...PROJECT_ROLES], description: 'ADMIN (can change this project) or CLIENT (read-only).' },
      },
      required: ['project_id', 'email', 'role'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  },
  {
    name: 'connect_inbox',
    title: 'Connect the project inbox',
    description:
      "Connect the project's shared inbox (such as info@ on the project's own domain) so the emails it receives " +
      'and sends are logged on the project. Only a shared project inbox — never one person\'s own mailbox: every ' +
      'email in it becomes visible to everyone with access to the project, including read-only client logins. ' +
      'Confirm that with the user before connecting. Only Hostinger mailboxes can be connected. The password is ' +
      "the mailbox's own password; Placemaker signs in to check it and stores it encrypted. It reads the mailbox, " +
      'and emails the team writes in the Enquiries tab are sent from this address with a copy saved in its Sent ' +
      'folder; nothing else in the mailbox is changed. Tell the user that too. Calling it again for the same ' +
      'address replaces the stored password.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: PROJECT_ID,
        email: { type: 'string', description: 'The address of the shared project inbox.' },
        password: { type: 'string', description: "The mailbox's password, exactly as set in Hostinger." },
        hostinger_confirmed: {
          type: 'boolean',
          description:
            "Set to true only when the mailbox is certainly hosted at Hostinger but its domain's mail records " +
            'do not show that yet, as on a domain set up in the last few hours.',
        },
      },
      required: ['project_id', 'email', 'password'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  },
]

const HANDLERS: Record<string, (ctx: ToolContext, args: Args) => Promise<unknown>> = {
  list_projects: listProjects,
  get_project: getProject,
  create_project: createProject,
  add_boundary: addBoundary,
  import_representatives: importRepresentatives,
  update_project: updateProject,
  invite_person: invitePerson,
  connect_inbox: connectInbox,
}

export function connectorHost(ctx: ToolContext): McpHost {
  return {
    serverInfo: { name: 'placemaker', title: 'Placemaker', version: '1.0.0' },
    instructions: INSTRUCTIONS,
    tools: TOOLS,
    async callTool(name, args) {
      try {
        return toolResult(await HANDLERS[name](ctx, args))
      } catch (err) {
        if (err instanceof ToolError) return toolError(err.message)
        // The error only: a tool's arguments can hold a mailbox password.
        console.error(`connector: ${name} failed`, err)
        return toolError(
          'Something went wrong in Placemaker and this may not have been done. Check with get_project before trying again.'
        )
      }
    },
  }
}
