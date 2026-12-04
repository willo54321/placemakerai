import { prisma } from './db'

/**
 * Addresses of everyone on the project team (any project role, plus super
 * admins) and of the mailboxes the project has connected. Their emails are
 * the team's own side of the correspondence, and they're never logged as
 * stakeholders on an email.
 */
export async function projectTeamEmails(projectId: string): Promise<Set<string>> {
  const [access, superAdmins, mailboxes] = await Promise.all([
    prisma.projectAccess.findMany({ where: { projectId }, select: { user: { select: { email: true } } } }),
    prisma.user.findMany({ where: { systemRole: 'SUPER_ADMIN' }, select: { email: true } }),
    prisma.projectMailbox.findMany({ where: { projectId }, select: { email: true } }),
  ])
  return new Set(
    [...access.map(a => a.user.email), ...superAdmins.map(u => u.email), ...mailboxes.map(m => m.email)]
      .filter((e): e is string => Boolean(e))
      .map(e => e.toLowerCase())
  )
}

const ID_CHUNK = 2000

/**
 * Which of these Message-IDs the project already holds, as an enquiry or a
 * message in a thread. The same email can reach us twice — through the
 * project address and through a connected mailbox, or through two connected
 * mailboxes — and must only be stored once.
 */
export async function storedMessageIds(projectId: string, ids: string[]): Promise<Set<string>> {
  const found = new Set<string>()
  const unique = Array.from(new Set(ids))
  for (let i = 0; i < unique.length; i += ID_CHUNK) {
    const chunk = unique.slice(i, i + ID_CHUNK)
    const [messages, enquiries] = await Promise.all([
      prisma.enquiryMessage.findMany({
        where: { messageId: { in: chunk }, enquiry: { projectId } },
        select: { messageId: true },
      }),
      prisma.enquiry.findMany({ where: { messageId: { in: chunk }, projectId }, select: { messageId: true } }),
    ])
    for (const row of [...messages, ...enquiries]) if (row.messageId) found.add(row.messageId)
  }
  return found
}
