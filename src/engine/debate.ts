/**
 * Structured disagreement between a worker and QA.
 *
 * When QA rejects work, the worker may contest a *judged* criterion (kind 'llm') with an argument that points at the
 * deliverable. QA then reconsiders only those criteria. Mechanical failures (a failing test, typecheck or missing file)
 * are ground truth and can never be argued away.
 *
 * Fail-safe: no model, a bad reply, or no verdict for a criterion all mean the rejection stands. A rebuttal on its own is
 * never evidence; QA is told to concede only when the deliverable itself shows the criterion is met.
 *
 * No imports on purpose: the model call is injected, so this is unit-testable with a scripted model.
 */

export interface DebateCriterion {
  id: string;
  text: string;
  kind: 'check' | 'file' | 'llm';
  passed: boolean | null;
  evidence?: string;
}

export type DebateAsk = (req: { label: 'debate'; system: string; prompt: string; maxTokens: number }) => Promise<string | null>;

export interface DebateTurn {
  id: string;
  criterion: string;
  /** What QA objected to. */
  objection: string;
  /** The worker's argument, or null when the worker accepted the objection. */
  rebuttal: string | null;
  /** QA's reply to the rebuttal; null when there was none to answer. */
  ruling: string | null;
  outcome: 'accepted' | 'conceded' | 'upheld';
}

export const MAX_CONTESTED = 3;
const MIN_ARGUMENT_CHARS = 20;
const DELIVERABLE_CHARS = 30_000;

function parseObject(reply: string | null): Record<string, unknown> | null {
  if (!reply) return null;
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(reply.slice(start, end + 1));
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Only judged criteria that failed can be contested. */
export function contestable(results: DebateCriterion[]): DebateCriterion[] {
  return results.filter((r) => r.passed === false && r.kind === 'llm').slice(0, MAX_CONTESTED);
}

async function askWorker(failed: DebateCriterion[], deliverable: string, title: string, ask: DebateAsk) {
  const reply = await ask({
    label: 'debate',
    maxTokens: 600,
    system:
      'You are the author of a deliverable that a reviewer rejected. For each failed criterion decide honestly: ' +
      '"fix" if the reviewer is right, or "dispute" only if the deliverable already satisfies the criterion and you can point to ' +
      'where. Never dispute to save effort. Reply with JSON only.',
    prompt:
      `Task: ${title}\n\nYour deliverable:\n${deliverable.slice(0, DELIVERABLE_CHARS)}\n\nFailed criteria:\n` +
      failed.map((c) => `${c.id}: ${c.text}\n  reviewer said: ${c.evidence ?? 'not met'}`).join('\n') +
      '\n\nReply as {"responses":[{"id":"c1","stance":"fix"|"dispute","argument":"quote or locate the part that meets it (dispute only)"}]}.',
  });
  const list = (parseObject(reply)?.responses ?? []) as Array<{ id?: unknown; stance?: unknown; argument?: unknown }>;
  const byId = new Map<string, { stance: string; argument: string }>();
  for (const r of Array.isArray(list) ? list : []) {
    if (typeof r?.id === 'string') byId.set(r.id, { stance: String(r.stance ?? ''), argument: typeof r.argument === 'string' ? r.argument.trim() : '' });
  }
  return byId;
}

async function askReviewer(disputed: Array<{ c: DebateCriterion; argument: string }>, deliverable: string, title: string, ask: DebateAsk) {
  const reply = await ask({
    label: 'debate',
    maxTokens: 600,
    system:
      'You are a strict, independent QA reviewer reconsidering criteria you failed. The author disputes some of them. ' +
      'An argument is not evidence: concede ONLY if the deliverable text itself clearly satisfies the criterion. ' +
      'If it is merely claimed, vague or missing, uphold your rejection. Reply with JSON only.',
    prompt:
      `Task: ${title}\n\nDeliverable:\n${deliverable.slice(0, DELIVERABLE_CHARS)}\n\nDisputed criteria:\n` +
      disputed.map(({ c, argument }) => `${c.id}: ${c.text}\n  your earlier finding: ${c.evidence ?? 'not met'}\n  author's argument: ${argument}`).join('\n') +
      '\n\nReply as {"rulings":[{"id":"c1","concede":true|false,"reason":"short, citing the deliverable"}]} covering every id.',
  });
  const list = (parseObject(reply)?.rulings ?? []) as Array<{ id?: unknown; concede?: unknown; reason?: unknown }>;
  const byId = new Map<string, { concede: boolean; reason: string }>();
  for (const r of Array.isArray(list) ? list : []) {
    if (typeof r?.id === 'string' && typeof r.concede === 'boolean') {
      byId.set(r.id, { concede: r.concede, reason: typeof r.reason === 'string' ? r.reason.trim().slice(0, 300) : '' });
    }
  }
  return byId;
}

export interface DebateOutcome {
  results: DebateCriterion[];
  turns: DebateTurn[];
  /** True when at least one rejection was withdrawn. */
  changed: boolean;
}

export async function debateFailures(
  results: DebateCriterion[],
  deliverable: string,
  title: string,
  ask: DebateAsk,
): Promise<DebateOutcome> {
  const failed = contestable(results);
  if (failed.length === 0 || !deliverable) return { results, turns: [], changed: false };

  const stances = await askWorker(failed, deliverable, title, ask);
  const disputed = failed
    .map((c) => ({ c, s: stances.get(c.id) }))
    .filter((x) => x.s?.stance === 'dispute' && x.s.argument.length >= MIN_ARGUMENT_CHARS)
    .map((x) => ({ c: x.c, argument: x.s!.argument.slice(0, 500) }));

  const rulings = disputed.length > 0 ? await askReviewer(disputed, deliverable, title, ask) : new Map<string, { concede: boolean; reason: string }>();
  const disputedIds = new Set(disputed.map((d) => d.c.id));

  const turns: DebateTurn[] = failed.map((c) => {
    const base = { id: c.id, criterion: c.text, objection: c.evidence ?? 'not met' };
    if (!disputedIds.has(c.id)) return { ...base, rebuttal: null, ruling: null, outcome: 'accepted' as const };
    const argument = disputed.find((d) => d.c.id === c.id)!.argument;
    const ruling = rulings.get(c.id);
    if (ruling?.concede) return { ...base, rebuttal: argument, ruling: ruling.reason || 'accepted', outcome: 'conceded' as const };
    return { ...base, rebuttal: argument, ruling: ruling?.reason || 'rejection stands', outcome: 'upheld' as const };
  });

  const conceded = new Map(turns.filter((t) => t.outcome === 'conceded').map((t) => [t.id, t]));
  const next = results.map((r) => {
    const t = conceded.get(r.id);
    return t ? { ...r, passed: true, evidence: `QA withdrew its rejection after the author's rebuttal: ${t.ruling}` } : r;
  });
  return { results: next, turns, changed: conceded.size > 0 };
}

/** Plain text for the step detail and the Linear mirror. */
export function formatDebate(turns: DebateTurn[]): string {
  return turns
    .map((t) => {
      const head = `${t.id} ${t.criterion}\n  QA: ${t.objection}`;
      if (t.outcome === 'accepted') return `${head}\n  Author: accepted, will fix`;
      return `${head}\n  Author: ${t.rebuttal}\n  QA: ${t.outcome === 'conceded' ? 'conceded' : 'held'}, ${t.ruling}`;
    })
    .join('\n\n');
}
