import { NextResponse } from 'next/server'
import { authorizeProject } from '@/lib/api-auth'
import { logAudit } from '@/lib/audit'
import { buildSci, SciError, type SciFonts } from '@/lib/sci/build-sci'

// The narrative is one model call over the whole consultation; allow for it.
export const maxDuration = 120

// DM Sans is embedded in the document so it renders the same everywhere.
async function loadFonts(origin: string): Promise<SciFonts> {
  try {
    const get = async (f: string) => {
      const res = await fetch(new URL(`/fonts/${f}`, origin))
      if (!res.ok) throw new Error(f)
      const bytes = new Uint8Array(await res.arrayBuffer())
      // a TrueType font starts 00 01 00 00 (anything else — e.g. a login page — is rejected)
      if (bytes.length < 1000 || bytes[0] !== 0 || bytes[1] !== 1 || bytes[2] !== 0 || bytes[3] !== 0) throw new Error(f)
      return bytes
    }
    const [regular, bold] = await Promise.all([get('DMSans-Regular.ttf'), get('DMSans-Bold.ttf')])
    return { regular, bold }
  } catch {
    return null // Word substitutes a similar font
  }
}

// POST — generate the Statement of Community Involvement as an editable .docx.
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  try {
    const fonts = await loadFonts(new URL(request.url).origin)
    const { buffer, fileName } = await buildSci(params.id, fonts)
    await logAudit({ projectId: params.id, action: 'report.sci', targetType: 'project', targetId: params.id })
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${fileName.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    })
  } catch (err) {
    if (err instanceof SciError) return NextResponse.json({ error: err.message }, { status: err.message === 'Project not found' ? 404 : 422 })
    console.error('SCI generation failed', err)
    return NextResponse.json({ error: 'The statement could not be generated. Please try again.' }, { status: 500 })
  }
}
