import 'server-only';

import { eq, sql } from 'drizzle-orm';
import { getDb, isDbConfigured } from '@/lib/db/client';
import { brandBrains } from '@/lib/db/schema';
import { sanitizeBrain, type BrandBrain } from '@/lib/brandBrain';

// In-memory fallback, used only when DATABASE_URL is not configured (local dev).
interface MemEntry { ownerSub: string; brain: BrandBrain }
const mem = new Map<string, MemEntry>();

// Create the table on first use so no manual migration step is needed (same as orgStore).
let ensured: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  if (!ensured) {
    ensured = (async () => {
      await getDb().execute(sql`CREATE TABLE IF NOT EXISTS brand_brains (
        org_id text PRIMARY KEY,
        owner_sub text NOT NULL,
        brain jsonb NOT NULL,
        rev integer NOT NULL DEFAULT 0,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`);
    })().catch((e) => { ensured = null; throw e; });
  }
  return ensured;
}

async function dbReady(): Promise<boolean> {
  if (!isDbConfigured()) return false;
  try { await ensureTable(); return true; } catch (e) {
    console.error('[brandBrainStore] database unavailable, using memory fallback:', (e as Error).message);
    return false;
  }
}

export interface StoredBrain { brain: BrandBrain; ownerSub: string }

export async function getBrain(orgId: string): Promise<StoredBrain | null> {
  if (await dbReady()) {
    const rows = await getDb().select().from(brandBrains).where(eq(brandBrains.orgId, orgId)).limit(1);
    const r = rows[0];
    if (!r) return null;
    const brain = sanitizeBrain(r.brain);
    return brain ? { brain, ownerSub: r.ownerSub } : null;
  }
  const e = mem.get(orgId);
  return e ? { brain: e.brain, ownerSub: e.ownerSub } : null;
}

export type SaveResult =
  | { ok: true }
  | { ok: false; reason: 'forbidden' }
  | { ok: false; reason: 'stale'; current: BrandBrain };

/**
 * Owner-only write. The first writer binds the org. A write whose `rev` is lower
 * than what is stored is refused as stale (another tab got there first), and the
 * current brain is returned so the caller can adopt it.
 */
export async function saveBrain(orgId: string, ownerSub: string, brain: BrandBrain): Promise<SaveResult> {
  const existing = await getBrain(orgId);
  if (existing && existing.ownerSub !== ownerSub) return { ok: false, reason: 'forbidden' };
  if (existing && brain.rev < existing.brain.rev) return { ok: false, reason: 'stale', current: existing.brain };

  if (await dbReady()) {
    await getDb()
      .insert(brandBrains)
      .values({ orgId, ownerSub, brain, rev: brain.rev })
      .onConflictDoUpdate({
        target: brandBrains.orgId,
        set: { brain, rev: brain.rev, updatedAt: sql`now()` },
        setWhere: sql`${brandBrains.ownerSub} = ${ownerSub}`,
      });
    return { ok: true };
  }
  mem.set(orgId, { ownerSub, brain });
  return { ok: true };
}
