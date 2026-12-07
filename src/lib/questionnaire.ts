/**
 * Structured questionnaires an agent can put in front of the user (the modal
 * form). Pure: parsing untrusted model/tool JSON, turning answers into brand
 * brain ops, and rendering answers back to an agent. No store, no network.
 */
import { isBrainSection, type BrainOp, type BrainSection } from './brandBrain';

export type FormKind = 'single' | 'multi' | 'text';

export interface FormQuestion {
  id: string;
  prompt: string;
  kind: FormKind;
  /** Choices for single/multi. The UI always adds an "Other" text box on top. */
  options: string[];
  /** Brand brain section the answer belongs to; answers without one are only returned to the agent. */
  section?: BrainSection;
  /** Short label prefixed to the stored fact ("Budget: $500"), for answers that are meaningless alone. */
  label?: string;
  placeholder?: string;
}

export interface FormAnswer {
  id: string;
  /** Chosen options and/or typed text. Empty when skipped. */
  values: string[];
  /** The user left this one to the agent. */
  skipped: boolean;
}

export const MAX_FORM_QUESTIONS = 6;
const MAX_PROMPT = 240;
const MAX_OPTION = 80;
const MAX_OPTIONS = 7;
const MAX_ANSWER = 600;

const text = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Accepts an array or a JSON string of questions; drops malformed ones; caps the count. */
export function parseFormQuestions(raw: unknown): FormQuestion[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try { list = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  const out: FormQuestion[] = [];
  for (const item of list) {
    if (out.length >= MAX_FORM_QUESTIONS) break;
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const prompt = text(r.prompt ?? r.question, MAX_PROMPT);
    if (prompt.length < 4) continue;
    const options = (Array.isArray(r.options) ? r.options : [])
      .map((o) => text(o, MAX_OPTION)).filter(Boolean)
      .filter((o, i, a) => a.indexOf(o) === i)
      .slice(0, MAX_OPTIONS);
    let kind: FormKind = r.kind === 'multi' ? 'multi' : r.kind === 'text' ? 'text' : 'single';
    // A choice question with nothing to choose from is really a text question.
    if (kind !== 'text' && options.length < 2) kind = 'text';
    out.push({
      id: `q${out.length + 1}`,
      prompt,
      kind,
      options: kind === 'text' ? [] : options,
      section: isBrainSection(r.section) ? r.section : undefined,
      label: text(r.label, 40) || undefined,
      placeholder: text(r.placeholder, 100) || undefined,
    });
  }
  return out;
}

/** Make answers line up with questions: one answer per question, cleaned and capped. */
export function normalizeAnswers(questions: FormQuestion[], answers: FormAnswer[]): FormAnswer[] {
  return questions.map((q) => {
    const a = answers.find((x) => x.id === q.id);
    const values = (a?.values ?? []).map((v) => text(v, MAX_ANSWER)).filter(Boolean).slice(0, q.kind === 'multi' ? MAX_OPTIONS + 1 : 1);
    return { id: q.id, values, skipped: !a || a.skipped || values.length === 0 };
  });
}

/**
 * What the brain learns from a submitted form: each answered question with a
 * section becomes a user-confirmed fact; each skipped one becomes an open
 * question, so agents know what is still unknown instead of guessing.
 */
export function answersToOps(questions: FormQuestion[], answers: FormAnswer[]): BrainOp[] {
  const ops: BrainOp[] = [];
  for (const [i, a] of normalizeAnswers(questions, answers).entries()) {
    const q = questions[i];
    if (a.skipped) {
      if (q.section) ops.push({ op: 'ask', text: q.prompt });
      continue;
    }
    if (!q.section) continue;
    const value = a.values.join('; ');
    ops.push({ op: 'add', section: q.section, text: q.label ? `${q.label}: ${value}` : value, source: 'user' });
  }
  return ops;
}

/** Plain-text transcript of a submitted form, for the agent that asked. */
export function formatAnswers(questions: FormQuestion[], answers: FormAnswer[]): string {
  return normalizeAnswers(questions, answers)
    .map((a, i) => `${questions[i].prompt}\n  -> ${a.skipped ? '(the user left this to you: use your best judgment and say what you assumed)' : a.values.join('; ')}`)
    .join('\n');
}
