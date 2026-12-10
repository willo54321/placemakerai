# CLAUDE.md - Placemaker.ai Project Guide

## Overview

Placemaker.ai is a public consultation platform for planning projects. It focuses on three core products: collecting feedback via interactive maps, custom feedback forms, and AI-powered analysis of all collected feedback (including public enquiries).

**Domain:** placemakerai.io

**Key differentiator — embed-first, no design system lock-in:** Placemaker works *with* an
organisation's existing consultation website rather than replacing it. The map, forms and enquiry
capture are embeds (`/embed/{projectId}`, `/forms/{formId}`) that drop into the client's own site
and inherit their branding via per-project styling (`embedPrimaryColor`, `embedFontFamily`,
`embedHideStreetLabels`, etc.). Competitors (Commonplace, Go Vocal/CitizenLab) are *destination*
platforms: the whole consultation site is hosted on their domain, so every project is forced into
their page templates and design system. Placemaker deliberately does not do this — the client's
site stays the client's site, on their domain, in their brand.

See `MARKETING.md` for the competitor teardown (Go Vocal, Commonplace), positioning, messaging and
the marketing-site build plan.

**Scope note (2026-08-28):** The product was deliberately descoped to the three core features above. Guided tours, construction issues mode, email campaigns, mailing lists/subscribers and panoramas were removed (recoverable from git history if ever needed).

**Re-added since (2026-09):** a lean **Stakeholder tracker/CRM** (register + power/interest matrix + engagement log; `/projects/[id]` Stakeholders tab, `api/projects/[id]/stakeholders/**`) and an **Enquiry inbox with outbound replies** (thread view + reply-by-email via Resend, `api/projects/[id]/enquiries/[enquiryId]/messages`). Public enquiry *submission* still also feeds AI analysis. Client-domain sending remains unbuilt. Both features are marketed on the homepage (`Services.tsx` items 05/06 with `StakeholderCrmDemo`/`EnquiryInboxDemo`).

**Inbound email threading (2026-09-09):** replies to platform emails land in the enquiries inbox
via Resend receiving — `POST /api/inbound/resend` handles the `email.received` webhook (svix
signature verified in `src/lib/webhook-verify.ts`, full message fetched via
`resend.emails.receiving.get`). Outbound Reply-To uses tagged project addresses
(`<localPart>+e-<threadToken>@` threads into an enquiry, `+c-<campaignId>@` marks a campaign
reply; bare `<localPart>@` creates a new enquiry) — only when `RESEND_WEBHOOK_SECRET` is set,
otherwise Reply-To stays the sending admin. Email-origin enquiries get `channel: 'email'`;
webhook retries dedup on `externalId`; auto-replies are skipped; project admins get a
notification email. Requires MX on placemakerai.io pointing at Resend (DNS is on Vercel).

**CC logging (2026-10-20):** teams that work from their own inbox can CC/BCC the bare project
address to log correspondence without using the Placemaker inbox. A team member's email (sender
has project access or is a super admin) with external recipients, or anyone's email with the
project only on CC/BCC, becomes a `channel: 'copied'` thread (read, no admin alert, excluded from
analysis/counts like `'outbound'`); external To/CC are stored on `EnquiryMessage.to`/`cc` and every
stakeholder on the email gets it in their engagement log. Reply-alls thread by In-Reply-To/References
against the stored `messageId` (on Enquiry and EnquiryMessage). Routing rules: `classifyNewThread`
in `src/lib/inbound-email.ts`.

**Connected mailboxes (2026-12-04):** a project can read a project inbox (a shared team mailbox
such as info@…) over IMAP so Inbox *and* Sent are logged with no CC — Settings → Connected
Mailboxes (`ProjectMailbox`; Hostinger/Gmail presets or any host; routes
`api/projects/[id]/mailboxes/**`). Engine `src/lib/mailbox-sync.ts`, pure rules
`src/lib/mailbox-rules.ts` (`planMailboxEmail`). Emails become the same `channel: 'copied'` threads +
stakeholder engagement rows as CC logging, deduped against it by Message-ID. Per-mailbox scope:
`stakeholders` (only emails with someone in the register) or `all` (every email that reached the
mailbox in the last 90 days and everything arriving afterwards; older than that, only what
`stakeholders` would keep — `scopeForEmail`, judged by arrival time against a rolling cutoff, so an
`all` mailbox left unsynced for over 90 days keeps only stakeholder emails from the oldest part of
the gap). Both scopes read back 365 days on the first sync, and adding a stakeholder backfills their
earlier emails. Newsletters, auto-replies and mail the project address already received are
skipped. Team-only mail (nobody outside the team on it — the team being the project's people, every
super admin and the project's mailboxes) is skipped by `stakeholders` mailboxes only: since
2026-12-07 (user decision: "remove the rule") an `all` mailbox logs it too, filed under the team
member who wrote it, or for its own sent mail the colleague it went to; mail the mailbox only sent
itself is never logged. Saved folder positions carry `CURSOR_VERSION` (`mailbox-rules.ts`); bump it
when a rule change should make every mailbox re-read its history window once (emails already
logged are recognised and left alone). **The sync is read-only** — nothing in the
mailbox is moved, flagged or deleted; the one thing Placemaker writes to a mailbox is the Sent copy
of an email the team sent from it (see "Sending from a connected inbox"). Passwords are AES-256-GCM sealed (`src/lib/secret-box.ts`,
`MAILBOX_ENCRYPTION_KEY`) and never returned by the API. The host is admin-supplied, so it must be a
public DNS name on port 993, resolved once and connected by IP (private ranges refused);
`MAILBOX_DEV_INSECURE=1` relaxes that outside production only (local GreenMail). Sync runs while
the Stakeholders/Enquiries tab is open (`useMailboxSync`: on opening, then every minute while the
page is in view, and on coming back into view; the server skips a mailbox read in the last 45 s,
so it's read about once a minute however many people have the tab open — 2026-12-07), "Sync now", after
connect/scope change/stakeholder add, and a daily cron (`/api/cron/mailbox-sync`, `CRON_SECRET`
bearer — Vercel Hobby allows one run a day). Automatic syncs leave a failing mailbox alone for
15 minutes so a changed password can't lock the account. Microsoft 365 (no basic-auth IMAP) is
not supported; Gmail needs an app password.

**Connect a project inbox (2026-12-04):** a guided flow (`ConnectInboxModal.tsx`: address →
password → live first sync), offered by a dismissible prompt on the Stakeholders tab (hidden once
the project has a connected mailbox) and a "Connect a project inbox" button in Settings →
Connected Mailboxes. **Only ever project inboxes** (explicit user decision 2026-12-04: "this
should not be an option only ever project inboxes"): a connected mailbox is a shared inbox such as
info@… that everyone on the project sees all of. There is no "my own inbox" option, no per-person
mailbox and no `personal` flag — do not add one. The flow saves `scope: 'all'`: every email
appears in the Enquiries tab for everyone with access to the project (read-only CLIENT logins
included), and emails with a stakeholder are also added to that stakeholder's log.
`ProjectMailbox.connectedById` only records who entered the password (Settings shows "Connected by
…"; a reconnect keeps the original). The Settings form is the manual route to the same thing (any
IMAP host; "Emails to log" defaults to every email, and each mailbox's scope can still be changed
there). Emails from a connected inbox arrive as already-read `copied` threads. In the Enquiries list those threads are
badged "Project inbox"; only a thread the team CC'd the project address on says "Copied in"
(`fromInbox` in `api/projects/[id]/enquiries`, from the mailbox prefix on `EnquiryMessage.externalId`).

The flow is **Hostinger only**: `POST mailboxes/detect` reads the address's MX records
(`mailProviderFromMx`) — Hostinger goes on to the password step; Gmail/Google Workspace and
Microsoft 365 addresses are told they can't be connected yet and given the CC address instead.
**Future build — Gmail / Google Workspace and Microsoft 365:** both need "Sign in with
Google/Microsoft" (OAuth; XOAUTH2 over IMAP or the Gmail/Graph APIs) with refresh tokens stored in
place of `passwordEnc`, a registered app on each side (Google's security review for mail-reading
scopes; Microsoft tenant admin consent), and a branch in the detect step. Not built.

**Sending from a connected inbox (2026-12-09, user go-ahead "build it"):** replies and "New
email" in the Enquiries tab go out from the project's connected inbox (info@…), not the Placemaker
address, so the recipient sees the client's own address and answers come back to that mailbox. Both
composers show a **From** picker once the project has an inbox Placemaker can send from
(`useSendFrom`/`SendFromSelect` in `enquiry-compose.tsx`; default = the first such inbox, the
person's pick is remembered per project in that browser; the other option is the Placemaker
address); the send routes take `fromMailboxId` (omitted/null = the Placemaker/Resend path, unchanged).
Engine `src/lib/mailbox-send.ts` (`sendFromMailbox`): SMTP with the saved mailbox password via
nodemailer (pinned exactly, with an `overrides` entry so next-auth's optional peer shares it), to
the provider's SMTP server from `smtpServerFor` in `mailbox-rules.ts` — **Hostinger only**
(`smtp.hostinger.com:465`; resolved once and connected by IP like the IMAP side; local GreenMail on
port 3025 under `MAILBOX_DEV_INSECURE`). `MailboxRow.canSend` says whether a mailbox can send. The
email is the body as typed plus the signature (no automatic "Hi {name}," or footer), From
"<Project name> <inbox address>", **no Reply-To and no Placemaker address anywhere**, our own
Message-ID, and In-Reply-To/References from the thread (`replyHeaders`) so it threads in the
recipient's mail app. Order matters: send → save the `EnquiryMessage` (`sentFrom` = the inbox
address, `messageId`, `providerId = 'mailbox:<server id>'`) → append a copy to the mailbox's Sent
folder over IMAP (marked read, Bcc kept). Hostinger does not save SMTP mail to Sent itself; the
copy is best-effort and a failure is a warning toast ("Sent, but a copy could not be saved…"),
never a failed send. Because the row exists before the copy is appended, the next sync recognises
the copy by Message-ID and does not log it twice. A send that fails sends nothing, saves nothing,
keeps the typed text and shows why (`describeSendError`) — it **never falls back** to the Placemaker
address. Sending does not touch the `ProjectMailbox` row (sync backoff is unaffected).
Answers arrive through the mailbox sync (about a minute while a tab is open): an inbound email
joining a thread that holds an inbox-sent email marks the thread **unread** and re-opens it if
closed (other connected-inbox mail still arrives already read); no admin alert email is sent.
Delivery: there are no Resend reports for these emails, so they show plain "Sent", never green
"Delivered" (`deliveryForEntry` with `sentFrom` → untracked). A recipient the SMTP server refuses
outright is marked at send time; a bounce report that Hostinger returns to the mailbox is matched
on the next sync (`applyBounces`: the report's `X-Hostinger-Mail-Id` equals the `ids=` value in the
send's 250 reply) and marks those recipients bounced → "Not delivered", thread unread and
re-opened, `enquiry.undelivered` audit entry with no actor (`via: 'mailbox'`). Bounce reports
themselves are not logged as enquiries. Checked against a real Hostinger mailbox 2026-12-09 (send,
Sent copy, real bounce). Not built: attachments, sending from Gmail/Microsoft 365 or other IMAP
hosts, a per-user From, campaigns from the inbox (campaigns still go out via Resend).

**Claude connector (2026-12-04):** a remote MCP server at `/api/mcp` that Claude (desktop, web and
mobile apps — added under Customize → Connectors → Add custom connector) uses to set up a new
project without a browser. It exists for the project-onboarding skill
(`~/Downloads/placemaker-project-onboarding-guide.md`, not in the repo). Eight tools —
`create_project`, `update_project`, `add_boundary`, `import_representatives`, `invite_person`,
`connect_inbox`, `get_project`, `list_projects` — described for Claude in
`src/lib/connector/tools.ts`, implemented in `actions.ts` (argument checks in `args.ts`).
**Deliberately narrow — this is what the user was promised, do not widen it without asking:**
- It works only on projects it created: `Project.createdVia = 'connector'`, checked by `ownProject`
  on every project-taking tool. A project made in the web app is refused (audited as
  `connector.refused`).
- It returns no feedback, enquiries or emails, and it deletes and removes nothing (no layer,
  access, mailbox or project removal; no close/archive).
- Every call is in the audit log under the person who connected it (`detail.via = 'connector'`).
  Tool arguments are never logged: `connect_inbox` carries a mailbox password.

Sign-in is OAuth (`oauth.ts` pure rules, `grants.ts` database): discovery under `/.well-known/`,
client registration at `/api/oauth/register` (signed client ids, no table), the approval page
`/oauth/authorize` (**super admins only**; a signed-out visitor goes through `/login`, whose
`callbackUrl` is honoured only for `/oauth/authorize?…`), and `/api/oauth/token` (PKCE, 1-hour
access tokens, 90-day refresh tokens that rotate; only hashes are stored, in
`ConnectorGrant`/`ConnectorToken`). The result is handed back only to Claude's own callback
(`https://claude.ai/api/mcp/auth_callback`, and the claude.com twin); loopback callbacks are
accepted outside production only, so Claude Code can connect to a local dev server
(`claude mcp add --transport http placemaker http://localhost:3002/api/mcp`) but not to the live
site. A connection stops working as soon as its user is no longer a super admin.
**Admin → Claude connector** (`/admin/connector`) shows the address to paste into Claude and
lists and disconnects connections. `protocol.ts` answers the 2026-07-28 MCP revision and the older
`initialize` ones on the same endpoint (plain JSON, no streaming, no session). In production every
address comes from `NEXTAUTH_URL`; elsewhere from the request (`base.ts`). Client ids and approval
tickets are signed with a key derived from `NEXTAUTH_SECRET`, so rotating it means removing and
re-adding the connector in Claude. Limits: 20 projects and 30 invitations an hour, 50 map layers a
project, `/api/mcp` 120 calls a minute per connection. `connect_inbox` needs Connected Mailboxes
live (`MAILBOX_ENCRYPTION_KEY`) and takes Hostinger mailboxes only, saved with `scope: 'all'`.
Not built: Client ID Metadata Documents (registration is dynamic only), logo and shapefile upload
(web app). Unit tests for the pure modules sit beside them (`oauth.test.ts`, `protocol.test.ts`,
`args.test.ts`). After a schema change restart `next dev` — it keeps the old Prisma client.

**Delivery sign (2026-12-05):** every email sent from the Enquiries tab (reply or "New email") shows
under its bubble whether it got through — green "Delivered" only once Resend has reported, for
**every** recipient (To, CC and BCC tracked separately), that the recipient's mail server accepted
it; never because the send call succeeded. "Delivered" does not mean inbox rather than junk, or
read. The send routes store Resend's id (`EnquiryMessage.providerId`) and a per-recipient list
(`deliveryRecipients`) and tag the email `category=enquiry` (`sentEmailFields`,
`src/lib/delivery-tracking.ts`). The status moves when Resend reports back: the same webhook as
inbound mail (`POST /api/inbound/resend`) takes `email.delivered`, `email.delivery_delayed`,
`email.bounced`, `email.complained`, `email.failed` and `email.suppressed` — **these events must
be ticked on the Resend webhook** — and opening a thread looks up single-recipient emails still
waiting (`refreshPendingDeliveries`; needs a full-access API key, a sending-only key is detected
and lookups stop). What a report means is in `src/lib/delivery-rules.ts` (pure, imported by the UI,
tested): reports arrive twice and out of order so a recipient only moves up and a failure sticks;
a bounce typed Transient/General or Undetermined is how an out-of-office reply is filed, so it never
overrides a delivery (alone it shows amber "Delivery not confirmed"; after a delay it means Resend
gave up). A report that beats the send route to the database gets a 503 (fresh, tagged) so Resend
retries. Every email on the account reports to this webhook, campaigns included: a report not
tagged as an enquiry email is acknowledged after one indexed read (`isTrackedEmail`), with no
transaction. An email that did not get through marks the thread unread, re-opens it, writes an
`enquiry.undelivered` audit entry and puts "Not delivered" on its list row (while it is the
thread's latest email sent from Placemaker). Statuses: `stored | unsent | sent | delayed |
unconfirmed | delivered | complained | bounced | failed | suppressed` (`unsent` = no
`RESEND_API_KEY`). Emails sent before this show plain "Sent"; so do emails sent from a connected
inbox (no Resend reports — a bounce is picked up from the mailbox instead, see "Sending from a
connected inbox"); logged copies (CC logging, connected mailboxes) show no sign; campaign emails are
not tracked. Local testing: the Resend SDK honours
`RESEND_BASE_URL`, so a stand-in server can play delivery reports with no real email sent.

**Removed 2026-11-30 — Guided tours** (explicit user decision): the authored map tours rebuilt in
2026-09 are gone again — the Guided Tours dashboard tab, the map embed's "Take the tour" button,
the `/embed/{projectId}/tour` route and the admin tour APIs (recoverable from git history if ever
needed). The `Tour`/`TourStop` models and `PublicPin.tourStopId` deliberately **stay** in
`prisma/schema.prisma` for now: dropping them is a separate production step for the user to
decide, and the public feedback left on tour stops remains intact as ordinary map comments.
Not to be confused with `src/components/ProductTour.tsx` + `User.showTour` — the dashboard
onboarding walkthrough, which stays.

**Re-added 2026-09-18 — Construction issues** (explicit user decision; rebuilt from the
pre-descope design with additions): residents report construction issues (noise, dust,
traffic/access, property damage, safety, working hours, other) on a dedicated map embed at
`/embed/{projectId}/issues` — pin or area, **name + email required** (unlike feedback pins),
**optional photo evidence** (public upload endpoint `/api/embed/{id}/issue-photo` → Vercel Blob
under `issues/{projectId}/`, base64 data-URL fallback locally; submitted `photoUrl` is validated
against that prefix so external URLs are rejected). **Issue reports are NEVER public** (explicit
user decision 2026-09-18): the embed is intake-only — the public API serves no issue pins under
any state, the admin PATCH rejects `approved` on issue-mode pins, and the reporter UI says so.
Issue reports are `PublicPin`s with `mode: 'issues'` (+ `photoUrl`, `resolved`, `resolvedAt`,
`resolvedNotes`); `collectFeedback` analyses ALL of them regardless of publication state (they
are consented submissions to the team, like enquiries), while feedback pins still join the
analysis corpus only once approved. They are kept out of every feedback surface (feedback tab,
counts, default embed GET filter on `mode`). Admin **Construction Issues** tab (`Collect`
group, `src/app/projects/[id]/issues.tsx`): resolve-with-notes/reopen, delete, category stats,
open/resolved filters — resolution notes are internal records (share via updates/campaigns, not
the map). Enabled per project via `issuesEnabled` (Website settings) with
`issueNotifyEmails` (comma-separated, parsed by `src/lib/issues.ts`) notifying e.g. the site
manager on each new report from the platform address. Mailing-consent opt-in feeds the
subscriber list (`source: 'issue_report'`).

**Re-added 2026-09-09 — Mailing list + campaigns** (explicit user decision to rebuild the descoped
feature): consented subscriber capture (`mailingConsent` on enquiry/external-feedback submissions,
public `POST /api/embed/{id}/subscribe`, manual add), a Mailing List tab (subscribers register +
CSV export + compose-and-send campaigns), campaign sending via Resend from the platform domain
(batches of 100, `{{name}}`/`{{project}}` personalisation, per-recipient unsubscribe token with
List-Unsubscribe/RFC 8058 one-click headers, confirm-page at `/unsubscribe`). Sent campaigns are
immutable send records; drafts are editable. Client-domain sending is still future work.

**Per-project sending addresses (2026-09-09):** each project sends campaigns and enquiry replies
from its own address on the platform domain — `Project.emailLocalPart` (unique, derived from the
project name at creation, editable in Settings) builds
`"<Project Name> <localpart@EMAIL_FROM-domain>"` via `getFromAddress(project)` in `src/lib/email.ts`
(helpers in `src/lib/email-identity.ts`). Falls back to the plain `EMAIL_FROM` platform address when
unset. Account emails (invite/reset) always use the platform address.

**Client logo (2026-12-03):** `Project.logoUrl` — uploaded in Settings → Client Logo or on the first
step of the New Project wizard (2026-12-08; picked there, saved once the project exists because the
storage folder is named after it — a logo that fails to save does not fail the project), shown in the
header card of the project Overview tab (beside the project name) and on the projects list cards
(to the right of the project name, not on the banner — user's choice 2026-12-08), and placed on the meeting-brief PDF (top right) and
the SCI cover (white plate above the title). Deliberately **not** on the public embeds (embed-first:
the client's own site carries their brand). Whatever is uploaded (PNG/JPG/WebP/SVG) is redrawn in the
browser as a trimmed PNG ≤ 800×400 (`prepareLogo` in `src/lib/project-logo.ts`) and stored under
`logos/{projectId}/` on Blob; the PATCH only accepts that prefix (`isAllowedLogoUrl`, same idea as
issue photos) because the server fetches the URL when it builds the SCI. An SVG is read as text first
(`drawableSvg`, 2026-12-08): every `<foreignObject>` is taken out, because Chrome and Safari refuse to
read back a canvas such an SVG was drawn on ("The canvas has been tainted by cross-origin data") and
a logo saved from Illustrator with its editing data always carries one; a size is added from the
viewBox when none is stated; and a vector is drawn large whatever size it states, so a 100 px wide SVG
is still stored at up to 800×400. An SVG that draws another SVG holding a `<foreignObject>` still
can't be read (plain "try a PNG or JPG" message), and a file that comes out blank is refused.

**Archived projects (2026-12-08):** `Project.status` is set in Settings → Status (Live / Closed /
Archived). Closed and archived projects refuse every public submission (`src/lib/project-status.ts`).
Archived projects are kept off the main projects list: the list shows an **Active / Archived**
toggle (only while something is archived; `src/app/projects/page.tsx`, filtered in the browser —
`GET /api/projects` still returns every project). Closed projects stay under Active. Archiving
changes nothing else (a connected inbox keeps syncing) and is undone by setting the status back.

**Paper responses + hard copy flag (2026-12-07):** completed paper feedback forms are scanned in as
responses to the online form they are a copy of — **Add paper responses** on a form's card (Feedback
Forms tab) and on its results page (`PaperResponsesModal.tsx`; admins only). Not the same as the
older **Scan paper form** button in the tab header, which turns a *blank* paper form into a new
online form (`form-reader.ts`, `forms/read`). Photos, scans and PDFs (up to 150 pages a batch,
`MAX_PAGES`) are turned into JPEG pages in the browser (`src/lib/paper-pages.ts`, pdf.js) and sent
one page a request, three at a time, to `POST …/forms/{formId}/responses/read`
(`src/lib/response-reader.ts`: Claude reads the page against the form's own questions — about 5 s
and 3–4 US cents a page, measured). Pure rules in `src/lib/paper-responses.ts` (tested):
`assembleDrafts` groups pages into forms — a page that starts the form begins a new one, so **each
form's pages must be scanned together and in order**; blank pages and anything that is not this form
are set aside under "Pages left out" (enter by hand, or add to a form). The team checks every form
beside its scan before saving; answers the reader was unsure of are marked "Check this" and a doubtful
tick never counts. `POST …/forms/{formId}/responses` saves them (`sanitisePaperData` keeps only values
the form's fields allow; at most 200 a call; audit `form.response.import`). **Scans are not stored**
— only the answers. A saved paper response has `FeedbackResponse.hardCopy = true`, `submittedAt` =
the "Received on" day (shown without a time) and `gdprConsent` false (that flag records the online
tick box; a paper form's consent is on the paper). A ticked mailing-list box with a readable email
adds the person to the mailing list. Paper responses can be added to a closed or unpublished form.
`hardCopy` is also a tick on any response ("Received as a hard copy", expanded response; PATCH
`…/responses/{responseId}` with `{ hardCopy }`) for forms typed in by hand through the online form.
Hard copies count everywhere online responses do — charts, AI analysis, SCI — and are told apart by
the "Hard copy" badge, the results page's "N online · M hard copy" line and "Received" filter
(`ResponseFilters.source` in `form-charts.ts`), the CSV `source` column (`online` / `hard copy`,
after `handled_at`) and the SCI ("Online and paper questionnaire", "N online and M on paper").
Read-only CLIENT logins see the badge and filter but not Mark handled / Delete / the tick
(`_isAdmin` on the form GET). Not built: splitting a form the reader merged wrongly (leave it out
and rescan), adding more pages once the review has started.

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19
- **Language:** TypeScript
- **Database:** PostgreSQL + Prisma ORM
- **Auth:** NextAuth.js (JWT strategy)
- **UI:** Tailwind CSS, Lucide icons
- **Maps:** Google Maps (`@react-google-maps/api`); Turf.js for server-side geometry.
- **Data Fetching:** TanStack React Query
- **Email:** Resend (account emails only: invite / password reset)
- **AI:** Anthropic Claude (claude-opus-4-8 via @anthropic-ai/sdk)

## Quick Commands

```bash
npm run dev          # Start dev server (port 3002)
npm run db:dev       # Start the LOCAL dev Postgres (embedded, port 54322, data in .devdb/)
npm run db:seed      # Seed local super-admin: dev@placemaker.local / devpassword
npm run build        # Build for production
npm run db:push      # Push Prisma schema to the LOCAL dev database (.env)
npm run db:push:prod # Push schema to PRODUCTION (reads .env.prod) — user runs this, not Claude
npm run db:backup:prod # pg_dump snapshot of prod into backups/ — run before every db:push:prod
npm run db:studio    # Open Prisma Studio
npm test             # Vitest unit tests
```

**Environments (2026-09-10):** local dev uses an embedded Postgres (`npm run db:dev`;
`DATABASE_URL` in `.env`/`.env.local` points at localhost:54322). The production database
URL lives only in the gitignored `.env.prod`, used by `db:push:prod`. On Vercel,
`DATABASE_URL` is scoped to Production only — preview/development deploys have no
database access. CI (`.github/workflows/ci.yml`) runs lint, vitest, build and a
non-blocking `npm audit` on every push/PR.

## Project Structure

```
/src
├── /app
│   ├── /api              # API routes
│   │   ├── /projects     # Project CRUD + sub-resources
│   │   ├── /embed        # Public embed APIs (no auth)
│   │   ├── /forms        # Public form submission
│   │   └── /admin        # Super-admin endpoints
│   ├── /projects/[id]    # Project dashboard (tabs)
│   ├── /embed/[id]       # Public embed pages (map + enquiry form)
│   └── /forms/[id]       # Public form pages
├── /components           # React components
│   └── InteractiveMap.tsx  # Main map component
├── /lib
│   ├── auth.ts           # NextAuth config
│   ├── db.ts             # Prisma client
│   ├── permissions.ts    # Role-based access
│   ├── email.ts          # Account emails (invite/reset)
│   └── ai.ts             # AI analysis (Anthropic Claude)
└── /hooks
    └── usePermissions.ts
```

## Key Database Models

| Model | Purpose |
|-------|---------|
| User | System users (systemRole: SUPER_ADMIN, USER) |
| Project | Main entity - consultation projects |
| ProjectAccess | User-project role (ADMIN, CLIENT) |
| PublicPin | Map feedback (pins, lines, polygons); `mode: 'issues'` rows are construction-issue reports with photo + resolution workflow |
| FeedbackForm | Custom forms with JSON field config |
| FeedbackResponse | Form submissions (data as JSON); `hardCopy` = received on paper (scanned in, or ticked by the team) |
| Enquiry | Public enquiry submissions (analyzed by AI; thread + outbound replies) |
| Subscriber | Mailing-list contact per project (consent record + unsubscribe token) |
| Campaign | Mailing-list email (draft → immutable sent record) |
| ProjectMailbox | Project inbox read over IMAP, and sent from over SMTP in the Enquiries tab (sealed password, per-folder cursors, scope; `connectedById` = who connected it) — always shared with the whole project, never one person's own |
| ConnectorGrant | One approved Claude connection (who approved it, which app, when last used, revoked or not) |
| ConnectorToken | Hashed access and refresh tokens of a connection |
| GeoLayer | GeoJSON boundaries |
| ImageOverlay | Custom map image overlays |
| MapMarker | Admin-authored map markers |
| AnalysisResult | Cached AI analysis per project |

## Authentication & Permissions

**System Roles:** SUPER_ADMIN (full access), USER (project-based access)

**Project Roles:** ADMIN (full), CLIENT (read-only)

**Key Functions (lib/permissions.ts):**
- `requireAuth()` - Throw if not authenticated
- `requireProjectAccess(projectId, role)` - Check project permission
- `hasProjectPermission(projectId, permission)` - Boolean check

**Public Routes (no auth):** /embed/*, /api/embed/*, /forms/*, /api/forms/*

**Claude connector routes (no session):** /api/mcp takes a connector bearer token; /api/oauth/*,
/oauth/authorize and /.well-known/* are the sign-in that issues it.

## API Patterns

```typescript
// Standard API route structure
export async function GET(request: Request, { params }: { params: { id: string } }) {
  const user = await requireAuth()
  await requireProjectAccess(params.id, 'ADMIN')

  const data = await prisma.model.findMany({ where: { projectId: params.id } })
  return NextResponse.json(data)
}
```

**Public embed APIs include CORS headers for cross-origin access.**

## Core Features

### 1. Interactive Map Feedback
- Public map embed: `/embed/{projectId}` (customizable colors, fonts, street labels)
- Visitors drop pins (positive, negative, question, comment) or draw lines/polygons
- Pin voting; admin approval workflow before pins appear publicly
- GeoJSON boundary layers and image overlays on the map
- Masterplan PDF import (2026-10-20): a georeferenced PDF (ArcGIS/QGIS GeoPDF — `/VP` +
  `/Measure /GEO`) is placed exactly from its embedded coordinates (`src/lib/geopdf.ts`; OSGB36
  control points get the datum shift via `src/lib/projection.ts`), rendered in the browser with
  pdf.js with basemap layers (`Image`, grids…) switched off so only the proposals overlay Google
  Maps (`src/lib/masterplan-pdf.ts`, `MasterplanImportModal.tsx`). Non-georeferenced PDFs/images
  start over the imported boundary for manual placement. Imported shapefiles/GeoJSON are styled
  automatically server-side (`src/lib/layer-style.ts`: red-line → unfilled red outline; categorical
  attribute → colour by value). shpjs already reprojects BNG correctly (proj4 knows D_OSGB_1936).
- Map key + areas (2026-10-21): a layered GIS PDF can be imported as one overlay per drawing
  layer (`createLayerSplitter` in `src/lib/masterplan-pdf.ts` isolates each layer by *difference*
  rendering, because ArcGIS tags content with both its layer and a data-frame group so a layer
  shown alone draws nothing; `ImageOverlay.color` holds the sampled key swatch; images are WebP).
  The layers are listed as a collapsible, toggleable **Map key** (`MapKey.tsx`); the feedback map
  itself stays as it was (user decision 2026-10-21). `Project.mapAreas` /
  `src/lib/map-areas.ts` exist (API + schema) but have no UI yet.
- Enquiry form embed: `/embed/{projectId}/enquiry` (submissions stored for AI analysis)
- Construction issue reporting: dedicated intake-only embed `/embed/{projectId}/issues`
  (name/email required, optional photo); reports are never shown publicly — triaged and
  resolved-with-notes in the Construction Issues tab

### 2. Custom Feedback Forms
- Drag-drop form builder with JSON field config
- Public form pages: `/forms/{formId}`
- External form submissions: `POST /api/projects/{id}/feedback` (auto-detects fields)
- Field types (`src/lib/form-fields.ts`): text/textarea/email/number/select/radio/checkbox/rating plus
  `heading` (section title + text, collects nothing), `matrix` (one single-choice answer per `rows`
  entry, stored as `{id}:{rowIndex}`), `subscribe` (mailing-list opt-in; ticked + an email field →
  `recordMailingConsent`), and `specify` on radio/checkbox (options that open a text box, stored as
  `{id}:specify:{optionIndex}`). Every field may carry `description` help text. Charts, CSV export,
  the response list and the AI corpus all go through `answerFields()` so matrix rows and specify
  boxes appear as their own questions.
- Client forms are seeded from `prisma/seed-*.ts` (e.g. `seed-finberry-form.ts`, run against prod
  with `npm run seed:finberry:prod`, user runs it).
- Paper copies of a form are scanned in as responses ("Add paper responses") and any response can be
  ticked as a hard copy — see "Paper responses + hard copy flag" above
- GDPR consent required on all public submissions (paper responses the team scans in carry none)

### 3. AI Analysis
- Sentiment analysis, theme extraction, and summary generation over map pins, form responses, and enquiries
- Uses Anthropic Claude (claude-opus-4-8) with structured outputs — see `src/lib/ai.ts`
- Results cached in AnalysisResult table

## Environment Variables

```bash
DATABASE_URL=          # PostgreSQL connection
NEXTAUTH_SECRET=       # JWT signing secret
NEXTAUTH_URL=          # Base URL (e.g., https://placemakerai.io)
RESEND_API_KEY=        # Email delivery (invite/reset emails)
RESEND_WEBHOOK_SECRET= # Svix signing secret for the inbound email.received webhook (enables inbound threading)
MAILBOX_ENCRYPTION_KEY= # Seals connected-mailbox passwords; changing or losing it means every mailbox must be reconnected
CRON_SECRET=           # Bearer token Vercel sends to /api/cron/* (daily mailbox sync)
ANTHROPIC_API_KEY=     # AI analysis (Claude)
KV_REST_API_URL=          # Global rate limiting — injected by the Vercel Upstash Marketplace
KV_REST_API_TOKEN=        # integration (Prod+Preview). UPSTASH_REDIS_REST_URL/_TOKEN also
                          # accepted (and win if both set). Without either pair, rate limiting
                          # falls back to per-instance memory (local dev does this).
```

## Common Tasks

### Add a new API endpoint
1. Create route file in `/src/app/api/...`
2. Use `requireAuth()` / `requireProjectAccess()` for protected routes
3. Return `NextResponse.json(data)`

### Add a new database model
1. Update `/prisma/schema.prisma`
2. Run `npm run db:push`
3. Import from `@/lib/db`

### External form integration
Projects can receive form submissions from external websites:
```
POST https://placemakerai.io/api/projects/{projectId}/feedback
Body: { name, email, ...fields, gdprConsent: true }
```
Requires `embedEnabled: true` on the project. Responses land in Feedback Forms ("External
Submissions"). A contact or enquiry form posts to `POST /api/embed/{projectId}/enquiries` instead
(`submitterName`, `submitterEmail`, `subject`, `message`, `gdprConsent: true`; fields not in the
contract are rejected) and becomes a thread in the Enquiries tab. Both endpoints are documented for
the client's developer in one place — the Embed tab, "Already have a form on your site?"
(`ApiEndpointPanel`, admins only; 2026-12-10). The Enquiries tab no longer carries its own card.

## Important Conventions

- All public submissions require `gdprConsent: true`
- Pin comments limited to 2000 characters
- Geographic clustering uses 3 decimal places (~100m precision)
- Dynamic imports for heavy components (FeedbackTab, EmbedSettingsTab)
- **No filler subtitle/annotation text.** Never add descriptive sub-headings that
  restate what a section/component shows or add marketing gloss (e.g. "The same
  feedback, sliced by zone — see where support and objection concentrate", "Where
  to focus engagement — each stakeholder plotted by…"). Let the heading and the
  data speak for themselves. Only add helper text when it conveys genuinely
  necessary, non-obvious information (e.g. a units caveat or a required action).
- **Embed-first:** the client's own website is the CMS. Do not build a page builder, homepage
  builder, or general content management surface — content that needs to be authored in Placemaker
  belongs in structured, themeable fields on the project, not a freeform canvas.

## Testing

- Mock auth context available for dev testing
- Test map page at `/test-map`
- Use Prisma Studio for database inspection

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
