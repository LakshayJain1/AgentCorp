import { NextRequest } from 'next/server';
import { getUserId } from '@/lib/session';
import { canViewOrg } from '@/lib/orgAccess';
import { rateLimit } from '@/lib/rateLimit';
import { ORG_ID_RE } from '@/lib/orgStore';
import { getBrain, saveBrain } from '@/lib/brandBrainStore';
import { MAX_BRAIN_BYTES, sanitizeBrain } from '@/lib/brandBrain';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// PUT: the owner saves their org's brand brain. The first writer owns the org id
// (same trust model as /api/org-state); the body is rebuilt from known fields.
export async function PUT(req: NextRequest) {
  const sub = await getUserId();
  if (!sub) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!rateLimit(`brand-brain:${sub}`, 60, 60_000)) {
    return Response.json({ error: 'Too many requests' }, { status: 429 });
  }

  const text = await req.text();
  if (text.length > MAX_BRAIN_BYTES * 1.5) return Response.json({ error: 'Payload too large' }, { status: 413 });

  let body: { orgId?: unknown; brain?: unknown };
  try { body = JSON.parse(text); } catch { return Response.json({ error: 'invalid json' }, { status: 400 }); }

  if (typeof body.orgId !== 'string' || !ORG_ID_RE.test(body.orgId)) {
    return Response.json({ error: 'invalid orgId' }, { status: 400 });
  }
  const brain = sanitizeBrain(body.brain);
  if (!brain) return Response.json({ error: 'brain required' }, { status: 400 });
  if (JSON.stringify(brain).length > MAX_BRAIN_BYTES) return Response.json({ error: 'Brain too large' }, { status: 413 });

  try {
    const r = await saveBrain(body.orgId, sub, brain);
    if (r.ok) return Response.json({ ok: true });
    if (r.reason === 'forbidden') return Response.json({ error: 'Forbidden' }, { status: 403 });
    return Response.json({ error: 'stale', brain: r.current }, { status: 409 });
  } catch (e) {
    console.error('[brand-brain] save failed:', (e as Error).message);
    return Response.json({ error: 'Storage unavailable' }, { status: 503 });
  }
}

// GET: the owner, or anyone allowed to view the org (member / invitee). Unknown
// and malformed ids look the same (404) so ids cannot be probed.
export async function GET(req: NextRequest) {
  const sub = await getUserId();
  if (!sub) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!rateLimit(`brand-brain-get:${sub}`, 120, 60_000)) {
    return Response.json({ error: 'Too many requests' }, { status: 429 });
  }

  const orgId = req.nextUrl.searchParams.get('orgId') ?? '';
  if (!ORG_ID_RE.test(orgId)) return Response.json({ found: false }, { status: 404 });

  try {
    const entry = await getBrain(orgId);
    if (entry && entry.ownerSub !== sub && !(await canViewOrg(sub, orgId))) {
      return Response.json({ found: false }, { status: 404 });
    }
    // No brain yet: only someone who can view the org learns that; everyone else gets 404.
    if (!entry) return Response.json({ found: false }, { status: 404 });
    return Response.json({ found: true, brain: entry.brain, readOnly: entry.ownerSub !== sub });
  } catch (e) {
    console.error('[brand-brain] read failed:', (e as Error).message);
    return Response.json({ found: false }, { status: 503 });
  }
}
