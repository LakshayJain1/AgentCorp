/**
 * Brand brain: the shared, durable understanding of one business (per org).
 * Pure module (no store, no network, no `server-only`) so the API route, the
 * client store, the agent tools and the unit tests all share one definition.
 *
 * A brain is a set of fixed sections, each holding short facts. Every fact says
 * where it came from, so agents can tell what the user told them apart from
 * what an agent inferred or researched.
 */

export const BRAIN_SECTIONS = [
  'idea',
  'audience',
  'problem',
  'offer',
  'positioning',
  'competitors',
  'channels',
  'tone',
  'goals',
  'constraints',
] as const;
export type BrainSection = (typeof BRAIN_SECTIONS)[number];

export const SECTION_LABELS: Record<BrainSection, string> = {
  idea: 'Business idea',
  audience: 'Target audience',
  problem: 'Problem solved',
  offer: 'Product / offer',
  positioning: 'Positioning',
  competitors: 'Competitors',
  channels: 'Channels & platforms',
  tone: 'Brand voice',
  goals: 'Goals',
  constraints: 'Constraints (budget, region, rules)',
};

export type FactSource = 'user' | 'agent';

export interface BrainFact {
  id: string;
  text: string;
  source: FactSource;
  /** Agent name when source is 'agent'. */
  by?: string;
  at: number;
}

export interface BrainOpenQuestion {
  id: string;
  text: string;
  at: number;
}

export interface BrandBrain {
  version: 1;
  /** Bumped on every accepted change; the API uses it to refuse stale overwrites. */
  rev: number;
  updatedAt: number;
  sections: Record<BrainSection, BrainFact[]>;
  openQuestions: BrainOpenQuestion[];
}

export const MAX_FACT_CHARS = 400;
export const MAX_FACTS_PER_SECTION = 30;
export const MAX_OPEN_QUESTIONS = 12;
export const MAX_BRAIN_BYTES = 64 * 1024;

export function isBrainSection(v: unknown): v is BrainSection {
  return typeof v === 'string' && (BRAIN_SECTIONS as readonly string[]).includes(v);
}

export function emptyBrain(): BrandBrain {
  const sections = {} as Record<BrainSection, BrainFact[]>;
  for (const s of BRAIN_SECTIONS) sections[s] = [];
  return { version: 1, rev: 0, updatedAt: 0, sections, openQuestions: [] };
}

export function isBrainEmpty(b: BrandBrain): boolean {
  return BRAIN_SECTIONS.every((s) => b.sections[s].length === 0);
}

const norm = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').replace(/[.!?\s]+$/, '').trim();
const clean = (s: unknown, max: number): string =>
  typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

let seq = 0;
function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Rebuild a brain from untrusted JSON: known sections only, capped, never stored verbatim. */
export function sanitizeBrain(input: unknown): BrandBrain | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const out = emptyBrain();
  out.rev = Math.max(0, Math.floor(num(raw.rev)));
  out.updatedAt = num(raw.updatedAt);
  const secs = (raw.sections && typeof raw.sections === 'object' ? raw.sections : {}) as Record<string, unknown>;
  for (const s of BRAIN_SECTIONS) {
    const list = Array.isArray(secs[s]) ? (secs[s] as unknown[]) : [];
    for (const f of list.slice(0, MAX_FACTS_PER_SECTION)) {
      if (!f || typeof f !== 'object') continue;
      const r = f as Record<string, unknown>;
      const text = clean(r.text, MAX_FACT_CHARS);
      if (!text) continue;
      out.sections[s].push({
        id: clean(r.id, 60) || newId('f'),
        text,
        source: r.source === 'user' ? 'user' : 'agent',
        by: clean(r.by, 60) || undefined,
        at: num(r.at),
      });
    }
  }
  const qs = Array.isArray(raw.openQuestions) ? (raw.openQuestions as unknown[]) : [];
  for (const q of qs.slice(0, MAX_OPEN_QUESTIONS)) {
    if (!q || typeof q !== 'object') continue;
    const r = q as Record<string, unknown>;
    const text = clean(r.text, MAX_FACT_CHARS);
    if (text) out.openQuestions.push({ id: clean(r.id, 60) || newId('oq'), text, at: num(r.at) });
  }
  return out;
}

export type BrainOp =
  | { op: 'add'; section: BrainSection; text: string; source: FactSource; by?: string }
  | { op: 'remove'; id: string }
  | { op: 'ask'; text: string }
  | { op: 'resolve'; id: string };

export interface ApplyResult {
  brain: BrandBrain;
  /** Human-readable outcome per op, in order; used as the tool's output. */
  notes: string[];
  changed: boolean;
}

/**
 * Apply ops to a brain without mutating the input. Duplicates (same text after
 * normalising) are ignored, and a user fact always wins over an agent one: if
 * the agent adds something the user already stated, nothing changes; if the
 * user restates an agent's fact, the fact is promoted to source 'user'.
 */
export function applyOps(brain: BrandBrain, ops: BrainOp[], now = Date.now()): ApplyResult {
  const next: BrandBrain = {
    ...brain,
    sections: Object.fromEntries(BRAIN_SECTIONS.map((s) => [s, [...brain.sections[s]]])) as Record<BrainSection, BrainFact[]>,
    openQuestions: [...brain.openQuestions],
  };
  const notes: string[] = [];
  let changed = false;

  for (const op of ops) {
    if (op.op === 'add') {
      const text = clean(op.text, MAX_FACT_CHARS);
      if (text.length < 3) { notes.push('skipped: empty fact'); continue; }
      const list = next.sections[op.section];
      const dup = list.findIndex((f) => norm(f.text) === norm(text));
      if (dup >= 0) {
        if (op.source === 'user' && list[dup].source !== 'user') {
          list[dup] = { ...list[dup], source: 'user', by: undefined, at: now };
          changed = true;
          notes.push(`confirmed by user: "${text}"`);
        } else {
          notes.push(`already known: "${text}"`);
        }
        continue;
      }
      if (list.length >= MAX_FACTS_PER_SECTION) {
        // Make room by dropping the oldest AGENT fact; never silently drop what the user said.
        const victim = list.findIndex((f) => f.source === 'agent');
        if (victim < 0) { notes.push(`skipped: ${SECTION_LABELS[op.section]} is full of user facts`); continue; }
        list.splice(victim, 1);
      }
      list.push({ id: newId('f'), text, source: op.source, by: op.source === 'agent' ? clean(op.by, 60) || undefined : undefined, at: now });
      changed = true;
      notes.push(`added to ${SECTION_LABELS[op.section]}: "${text}"`);
    } else if (op.op === 'remove') {
      let removed = false;
      for (const s of BRAIN_SECTIONS) {
        const i = next.sections[s].findIndex((f) => f.id === op.id);
        if (i >= 0) { next.sections[s].splice(i, 1); removed = true; break; }
      }
      changed = changed || removed;
      notes.push(removed ? `removed ${op.id}` : `no fact with id ${op.id}`);
    } else if (op.op === 'ask') {
      const text = clean(op.text, MAX_FACT_CHARS);
      if (text.length < 5) { notes.push('skipped: empty question'); continue; }
      if (next.openQuestions.some((q) => norm(q.text) === norm(text))) { notes.push('question already open'); continue; }
      if (next.openQuestions.length >= MAX_OPEN_QUESTIONS) next.openQuestions.shift();
      next.openQuestions.push({ id: newId('oq'), text, at: now });
      changed = true;
      notes.push(`noted open question: "${text}"`);
    } else if (op.op === 'resolve') {
      const i = next.openQuestions.findIndex((q) => q.id === op.id);
      if (i >= 0) { next.openQuestions.splice(i, 1); changed = true; notes.push(`resolved ${op.id}`); }
      else notes.push(`no open question with id ${op.id}`);
    }
  }

  if (changed) {
    next.rev = brain.rev + 1;
    next.updatedAt = now;
  }
  return { brain: next, notes, changed };
}

/**
 * Compact text for agent prompts. Capped so a full brain costs a bounded number
 * of tokens; user-stated facts are listed first because they outrank inferences.
 */
export function summarizeBrain(brain: BrandBrain, maxChars = 2200): string {
  if (isBrainEmpty(brain)) return '';
  const lines: string[] = [];
  for (const s of BRAIN_SECTIONS) {
    const facts = [...brain.sections[s]].sort((a, b) => Number(b.source === 'user') - Number(a.source === 'user'));
    if (facts.length === 0) continue;
    lines.push(`${SECTION_LABELS[s]}:`);
    for (const f of facts) lines.push(`- ${f.text}${f.source === 'agent' ? ' (agent finding, unconfirmed)' : ''}`);
  }
  if (brain.openQuestions.length > 0) {
    lines.push('Still unknown:');
    for (const q of brain.openQuestions) lines.push(`- ${q.text}`);
  }
  const text = lines.join('\n');
  return text.length > maxChars ? `${text.slice(0, maxChars - 1).trimEnd()}…` : text;
}

/** Which sections are still empty: what an intake questionnaire should ask about next. */
export function missingSections(brain: BrandBrain): BrainSection[] {
  return BRAIN_SECTIONS.filter((s) => brain.sections[s].length === 0);
}
