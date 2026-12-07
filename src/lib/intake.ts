/**
 * Brainstorm intake: turning a first business idea into (1) a short tailored
 * questionnaire and (2) a proposed plan the user approves. Pure: builds the
 * prompts, parses and validates model output, and supplies deterministic
 * fallbacks. The orchestrator owns the model calls and the UI round-trips.
 */
import { extractJsonObject } from '../engine/json';
import { missingSections, summarizeBrain, type BrainSection, type BrandBrain } from './brandBrain';
import { parseFormQuestions, type FormQuestion } from './questionnaire';

export type PlanRole = 'researcher' | 'sales' | 'finance' | 'ops' | 'engineer';
export const PLAN_ROLES: PlanRole[] = ['researcher', 'sales', 'finance', 'ops', 'engineer'];

export interface PlanItem {
  title: string;
  role: PlanRole;
  description: string;
}

export const MAX_PLAN_ITEMS = 5;

export interface IntakeResult {
  isBusinessIdea: boolean;
  /** One-sentence restatement of the idea, in the user's terms. */
  idea: string;
  questions: FormQuestion[];
}

export const INTAKE_SYSTEM =
  'You are the CEO of a small team of AI agents. You decide whether a message describes a business, product, brand or startup the user wants to ' +
  'build, launch or grow, and if so you write the few questions you need answered before the team starts. Reply with ONE JSON object and nothing else.';

export function buildIntakePrompt(request: string, brain: BrandBrain): string {
  const known = summarizeBrain(brain, 1200);
  const gaps = missingSections(brain).join(', ');
  return [
    `User message:\n"""${request.slice(0, 1500)}"""`,
    known ? `\nAlready known about the business:\n${known}` : '',
    '',
    'Reply as JSON: {"isBusinessIdea": boolean, "idea": "<one sentence restating the idea>", "questions": [ ... ]}',
    'isBusinessIdea is true ONLY if the user describes a business/product/brand/startup they want help building, launching or growing. ' +
      'Greetings, coding questions, small tasks and chit-chat are false (then idea is "" and questions is []).',
    'If true, write 3 to 5 questions, each {"prompt": "...", "kind": "single"|"multi"|"text", "options": ["...", "..."], "section": "<section>", "label": "<short label>"}.',
    `section is one of: idea, audience, problem, offer, positioning, competitors, channels, tone, goals, constraints. Sections still unknown: ${gaps || 'none'}.`,
    'Ask only what the message does not already say. Prefer single/multi with 3-6 plausible options (the user can always type their own). ' +
      'Cover the most useful unknowns first: who it is for, what exactly is sold, who they compete with, budget/region/timeline, how they want to sound. Keep each prompt under 20 words.',
  ].filter((l) => l !== undefined).join('\n');
}

export function parseIntake(raw: string | null): IntakeResult | null {
  if (!raw) return null;
  const obj = extractJsonObject(raw);
  if (!obj || typeof obj !== 'object') return null;
  const r = obj as Record<string, unknown>;
  const isBusinessIdea = r.isBusinessIdea === true;
  const idea = typeof r.idea === 'string' ? r.idea.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  return { isBusinessIdea, idea, questions: isBusinessIdea ? parseFormQuestions(r.questions) : [] };
}

/** Used when the model said "business idea" but gave no usable questions. Skips sections already known. */
export function fallbackIntakeQuestions(brain: BrandBrain): FormQuestion[] {
  const all: Array<{ section: BrainSection; q: Omit<FormQuestion, 'id'> }> = [
    { section: 'audience', q: { prompt: 'Who is this mainly for?', kind: 'single', options: ['Consumers', 'Small businesses', 'Enterprises', 'Creators / freelancers', 'Not sure yet'], section: 'audience', label: 'Audience' } },
    { section: 'offer', q: { prompt: 'What exactly will you sell or offer?', kind: 'text', options: [], section: 'offer', placeholder: 'A product, a service, a subscription…' } },
    { section: 'competitors', q: { prompt: 'Do you already know who you compete with?', kind: 'text', options: [], section: 'competitors', label: 'Known competitors', placeholder: 'Names or links, or leave blank' } },
    { section: 'goals', q: { prompt: 'What does success look like in the first 3 months?', kind: 'single', options: ['First paying customers', 'A working prototype', 'An audience / waitlist', 'Investor-ready deck', 'Validate the idea'], section: 'goals', label: 'First goal' } },
    { section: 'constraints', q: { prompt: 'Any constraints we should respect?', kind: 'multi', options: ['Tiny budget', 'Solo founder', 'One country/region only', 'Must launch fast', 'Regulated industry'], section: 'constraints' } },
    { section: 'tone', q: { prompt: 'How should the brand sound?', kind: 'single', options: ['Friendly and casual', 'Professional', 'Bold and playful', 'Premium and minimal'], section: 'tone', label: 'Brand voice' } },
  ];
  const missing = new Set(missingSections(brain));
  const picked = all.filter((a) => missing.has(a.section)).slice(0, 5);
  return parseFormQuestions((picked.length > 0 ? picked : all.slice(0, 3)).map((a) => a.q));
}

export const PLAN_SYSTEM =
  'You are the CEO of a small team of AI agents planning the first week of work for a new business. Reply with ONE JSON object and nothing else.';

export function buildPlanPrompt(brain: BrandBrain, feedback?: string): string {
  return [
    `What we know about the business:\n${summarizeBrain(brain, 2200) || '(little so far)'}`,
    feedback ? `\nThe user rejected the previous plan and said: "${feedback.slice(0, 400)}". Change the plan accordingly.` : '',
    '',
    `Propose ${MAX_PLAN_ITEMS - 2} to ${MAX_PLAN_ITEMS} concrete tasks the team can do right now with research and writing (no code, no accounts, no spending). Order them so earlier ones feed later ones.`,
    'Typical good tasks: competitor analysis, customer/market research, positioning and brand voice, a launch/go-to-market plan, a landing-page copy draft, a rough budget.',
    'Reply as JSON: {"tasks": [{"title": "<under 70 chars>", "role": "researcher"|"sales"|"finance"|"ops"|"engineer", "description": "<what to produce, 1-2 sentences>"}]}',
  ].join('\n');
}

export function parsePlan(raw: string | null): PlanItem[] {
  if (!raw) return [];
  const obj = extractJsonObject(raw);
  const list = obj && typeof obj === 'object' ? (obj as Record<string, unknown>).tasks : null;
  if (!Array.isArray(list)) return [];
  const out: PlanItem[] = [];
  for (const t of list) {
    if (out.length >= MAX_PLAN_ITEMS) break;
    if (!t || typeof t !== 'object') continue;
    const r = t as Record<string, unknown>;
    const title = typeof r.title === 'string' ? r.title.replace(/\s+/g, ' ').trim().slice(0, 90) : '';
    if (title.length < 4) continue;
    const role = PLAN_ROLES.includes(r.role as PlanRole) ? (r.role as PlanRole) : 'researcher';
    const description = typeof r.description === 'string' ? r.description.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    out.push({ title, role, description: description || title });
  }
  return out;
}

/** The plan to propose if the model gives none we can use. Generic on purpose: it still gets the real brain as context. */
export function fallbackPlan(): PlanItem[] {
  return [
    { title: 'Competitor and market analysis', role: 'researcher', description: 'Find the closest competitors, what they charge and how they position themselves, and where the gaps are. Cite sources.' },
    { title: 'Target customer and positioning', role: 'sales', description: 'Define the ideal customer, their main problem, and a positioning statement that sets this business apart.' },
    { title: 'Brand voice and launch plan', role: 'ops', description: 'Write a short brand voice guide and a step-by-step plan to launch an online presence on a small budget.' },
  ];
}

export function planToItems(plan: PlanItem[]): string[] {
  return plan.map((p) => `${p.title}: ${p.description}`);
}

/** Only worth probing the model for an idea while the brain has none, and not forever for people who never have one. */
export const MAX_INTAKE_CHECKS = 3;
export function shouldCheckIntake(brain: BrandBrain, request: string, checksSoFar: number): boolean {
  if (brain.sections.idea.length > 0) return false;
  if (checksSoFar >= MAX_INTAKE_CHECKS) return false;
  return request.trim().length >= 20;
}
