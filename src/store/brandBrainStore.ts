import { create } from 'zustand';
import { applyOps, emptyBrain, sanitizeBrain, summarizeBrain, type BrainOp, type BrandBrain } from '@/lib/brandBrain';

/**
 * Client side of the brand brain. The server (Neon, keyed by org id) is the
 * source of truth; localStorage is a per-org cache so the brain still works
 * offline, on the desktop shell, or before the first sync lands.
 */

const LS_PREFIX = 'agentcorp_brand_brain:';
const SAVE_DEBOUNCE_MS = 800;

type SyncStatus = 'idle' | 'loading' | 'saving' | 'saved' | 'offline';

interface BrainState {
  orgId: string;
  brain: BrandBrain;
  /** True when this user is a viewer of someone else's org: never write. */
  readOnly: boolean;
  status: SyncStatus;
  hydrate: (orgId: string) => Promise<void>;
  /** Apply ops, persist locally right away and to the server shortly after. */
  apply: (ops: BrainOp[]) => { notes: string[]; changed: boolean };
}

function readLocal(orgId: string): BrandBrain | null {
  try {
    const raw = localStorage.getItem(LS_PREFIX + orgId);
    return raw ? sanitizeBrain(JSON.parse(raw)) : null;
  } catch { return null; }
}

function writeLocal(orgId: string, brain: BrandBrain): void {
  try { localStorage.setItem(LS_PREFIX + orgId, JSON.stringify(brain)); } catch { /* storage full or unavailable */ }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useBrandBrainStore = create<BrainState>((set, get) => {
  const save = async () => {
    const { orgId, brain, readOnly } = get();
    if (!orgId || readOnly || brain.rev === 0) return;
    set({ status: 'saving' });
    try {
      const res = await fetch('/api/brand-brain', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orgId, brain }),
      });
      if (res.status === 409) {
        // Another tab/device got ahead: adopt the server's version rather than clobber it.
        const body = (await res.json().catch(() => null)) as { brain?: unknown } | null;
        const current = sanitizeBrain(body?.brain);
        if (current && get().orgId === orgId) { set({ brain: current, status: 'saved' }); writeLocal(orgId, current); return; }
      }
      if (res.status === 403) { set({ readOnly: true, status: 'offline' }); return; }
      set({ status: res.ok ? 'saved' : 'offline' });
    } catch {
      set({ status: 'offline' });
    }
  };

  return {
    orgId: '',
    brain: emptyBrain(),
    readOnly: false,
    status: 'idle',

    hydrate: async (orgId) => {
      if (!orgId) return;
      if (get().orgId === orgId && get().status !== 'idle') return;
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
      const local = readLocal(orgId) ?? emptyBrain();
      set({ orgId, brain: local, readOnly: false, status: 'loading' });
      try {
        const res = await fetch(`/api/brand-brain?orgId=${encodeURIComponent(orgId)}`);
        if (get().orgId !== orgId) return; // org changed while loading
        if (res.ok) {
          const body = (await res.json()) as { brain?: unknown; readOnly?: boolean };
          const remote = sanitizeBrain(body.brain);
          if (remote && (body.readOnly || remote.rev >= local.rev)) {
            set({ brain: remote, readOnly: body.readOnly === true, status: 'saved' });
            writeLocal(orgId, remote);
            return;
          }
          // Local is ahead (edited offline): push it up.
          set({ status: 'idle' });
          if (local.rev > 0) { set({ status: 'saving' }); void save(); }
          return;
        }
        // 404 = no server copy yet; push whatever we have locally.
        set({ status: res.status === 404 ? 'idle' : 'offline' });
        if (res.status === 404 && local.rev > 0) void save();
      } catch {
        if (get().orgId === orgId) set({ status: 'offline' });
      }
    },

    apply: (ops) => {
      const { orgId, brain, readOnly } = get();
      if (readOnly) return { notes: ['the brand brain is read-only for you'], changed: false };
      const r = applyOps(brain, ops);
      if (!r.changed) return { notes: r.notes, changed: false };
      set({ brain: r.brain });
      if (orgId) {
        writeLocal(orgId, r.brain);
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => { saveTimer = null; void save(); }, SAVE_DEBOUNCE_MS);
      }
      return { notes: r.notes, changed: true };
    },
  };
});

/** Prompt-ready summary of the current brain ('' when nothing is known yet). */
export function getBrandBrainSummary(): string {
  return summarizeBrain(useBrandBrainStore.getState().brain);
}
