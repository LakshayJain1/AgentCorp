/** Questionnaire parsing, brain ops from answers, and the intake parsers. No model, no network. Run: npm run test:store */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFormQuestions, answersToOps, formatAnswers, normalizeAnswers, MAX_FORM_QUESTIONS } from '../src/lib/questionnaire.ts';
import { applyOps, emptyBrain } from '../src/lib/brandBrain.ts';
import { parseIntake, parsePlan, fallbackIntakeQuestions, fallbackPlan, shouldCheckIntake, buildIntakePrompt, MAX_PLAN_ITEMS } from '../src/lib/intake.ts';

test('parseFormQuestions accepts a JSON string, assigns ids, drops junk', () => {
  const qs = parseFormQuestions(JSON.stringify([
    { prompt: 'Who is it for?', kind: 'single', options: ['Consumers', 'Businesses'], section: 'audience' },
    { prompt: 'x' },
    null,
    { prompt: 'What do you sell?', kind: 'text', section: 'nonsense' },
  ]));
  assert.deepEqual(qs.map((q) => q.id), ['q1', 'q2']);
  assert.equal(qs[0].section, 'audience');
  assert.equal(qs[1].section, undefined);
  assert.deepEqual(parseFormQuestions('not json'), []);
  assert.deepEqual(parseFormQuestions({ a: 1 }), []);
});

test('a choice question with fewer than two options becomes a text question', () => {
  const [q] = parseFormQuestions([{ prompt: 'Pick something', kind: 'single', options: ['only one'] }]);
  assert.equal(q.kind, 'text');
  assert.deepEqual(q.options, []);
});

test('options are deduped and capped, questions are capped', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ prompt: `Question number ${i}`, kind: 'multi', options: ['a', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }));
  const qs = parseFormQuestions(many);
  assert.equal(qs.length, MAX_FORM_QUESTIONS);
  assert.ok(qs[0].options.length <= 7);
  assert.equal(new Set(qs[0].options).size, qs[0].options.length);
});

const qs = parseFormQuestions([
  { prompt: 'Who is it for?', kind: 'single', options: ['Consumers', 'Businesses'], section: 'audience' },
  { prompt: 'Monthly budget?', kind: 'single', options: ['<$100', '$100-500'], section: 'constraints', label: 'Budget' },
  { prompt: 'Anything else?', kind: 'text' },
  { prompt: 'Who do you compete with?', kind: 'text', section: 'competitors' },
]);

test('answered questions become user facts, skipped ones become open questions', () => {
  const ops = answersToOps(qs, [
    { id: 'q1', values: ['Consumers'], skipped: false },
    { id: 'q2', values: ['$100-500'], skipped: false },
    { id: 'q3', values: ['free text'], skipped: false },
    { id: 'q4', values: [], skipped: true },
  ]);
  assert.deepEqual(ops, [
    { op: 'add', section: 'audience', text: 'Consumers', source: 'user' },
    { op: 'add', section: 'constraints', text: 'Budget: $100-500', source: 'user' },
    { op: 'ask', text: 'Who do you compete with?' },
  ]);
  const brain = applyOps(emptyBrain(), ops).brain;
  assert.equal(brain.sections.audience[0].source, 'user');
  assert.equal(brain.openQuestions.length, 1);
});

test('answers are normalised: missing answers are skipped, single choice keeps one value', () => {
  const out = normalizeAnswers(qs, [{ id: 'q1', values: ['Consumers', 'Businesses'], skipped: false }]);
  assert.equal(out.length, qs.length);
  assert.deepEqual(out[0].values, ['Consumers']);
  assert.ok(out[1].skipped && out[2].skipped);
});

test('the agent transcript says plainly what was left to it', () => {
  const t = formatAnswers(qs, [{ id: 'q1', values: ['Consumers'], skipped: false }]);
  assert.match(t, /Who is it for\?\n {2}-> Consumers/);
  assert.match(t, /left this to you/);
});

test('parseIntake reads fenced JSON and ignores questions for non-ideas', () => {
  const idea = parseIntake('```json\n{"isBusinessIdea":true,"idea":"A dog-walking marketplace","questions":[{"prompt":"Which city first?","kind":"text","section":"constraints"}]}\n```')!;
  assert.ok(idea.isBusinessIdea);
  assert.equal(idea.questions.length, 1);
  const no = parseIntake('{"isBusinessIdea":false,"idea":"","questions":[{"prompt":"ignored question","kind":"text"}]}')!;
  assert.equal(no.isBusinessIdea, false);
  assert.equal(no.questions.length, 0);
  assert.equal(parseIntake('sure thing!'), null);
  assert.equal(parseIntake(null), null);
});

test('fallback questions skip sections the brain already knows, and always return something', () => {
  const known = applyOps(emptyBrain(), [{ op: 'add', section: 'audience', text: 'Busy parents', source: 'user' }]).brain;
  const sections = fallbackIntakeQuestions(known).map((q) => q.section);
  assert.ok(!sections.includes('audience'));
  assert.ok(fallbackIntakeQuestions(known).length >= 3);
  assert.ok(fallbackIntakeQuestions(emptyBrain()).length <= 5);
});

test('parsePlan validates roles, caps the list, and falls back to researcher', () => {
  const plan = parsePlan(JSON.stringify({ tasks: [
    { title: 'Competitor analysis', role: 'researcher', description: 'Find them' },
    { title: 'Weird role task', role: 'wizard' },
    { title: 'x' },
    ...Array.from({ length: 10 }, (_, i) => ({ title: `Extra task ${i}`, role: 'ops' })),
  ] }));
  assert.equal(plan.length, MAX_PLAN_ITEMS);
  assert.equal(plan[1].role, 'researcher');
  assert.equal(plan[1].description, 'Weird role task');
  assert.deepEqual(parsePlan('nonsense'), []);
  assert.ok(fallbackPlan().length >= 3);
});

test('intake is only probed while the brain has no idea, with a cap and a minimum length', () => {
  const b = emptyBrain();
  assert.equal(shouldCheckIntake(b, 'hi', 0), false);
  assert.equal(shouldCheckIntake(b, 'I want to start a dog walking business', 0), true);
  assert.equal(shouldCheckIntake(b, 'I want to start a dog walking business', 3), false);
  const withIdea = applyOps(b, [{ op: 'add', section: 'idea', text: 'Dog walking', source: 'user' }]).brain;
  assert.equal(shouldCheckIntake(withIdea, 'I want to start a dog walking business', 0), false);
});

test('the intake prompt carries the message and lists unknown sections', () => {
  const p = buildIntakePrompt('A dog walking marketplace for busy owners', emptyBrain());
  assert.match(p, /dog walking marketplace/);
  assert.match(p, /Sections still unknown: idea, audience/);
});
