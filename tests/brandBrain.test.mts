/** Brand brain core: ops, dedupe, trust order, sanitising, summary. No model, no network. Run: npm run test:unit */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOps, emptyBrain, isBrainEmpty, missingSections, sanitizeBrain, summarizeBrain,
  MAX_FACTS_PER_SECTION, MAX_FACT_CHARS, type BrandBrain,
} from '../src/lib/brandBrain.ts';

const add = (b: BrandBrain, section: 'audience' | 'competitors' | 'idea', text: string, source: 'user' | 'agent' = 'agent') =>
  applyOps(b, [{ op: 'add', section, text, source }]).brain;

test('an empty brain is empty and every section is missing', () => {
  const b = emptyBrain();
  assert.ok(isBrainEmpty(b));
  assert.equal(missingSections(b).length, 10);
  assert.equal(summarizeBrain(b), '');
});

test('add bumps rev once and does not mutate the input', () => {
  const b = emptyBrain();
  const r = applyOps(b, [{ op: 'add', section: 'idea', text: 'A dog-walking marketplace', source: 'user' }]);
  assert.equal(r.brain.rev, 1);
  assert.equal(b.rev, 0);
  assert.equal(b.sections.idea.length, 0);
  assert.equal(r.brain.sections.idea.length, 1);
});

test('duplicates are ignored (case, spacing, trailing punctuation)', () => {
  let b = add(emptyBrain(), 'audience', 'Busy urban professionals.');
  const r = applyOps(b, [{ op: 'add', section: 'audience', text: '  busy  urban professionals ', source: 'agent' }]);
  assert.equal(r.changed, false);
  assert.equal(r.brain.rev, b.rev);
  assert.equal(r.brain.sections.audience.length, 1);
});

test('a user restating an agent finding promotes it to user-confirmed', () => {
  const b = add(emptyBrain(), 'competitors', 'Rover is the market leader', 'agent');
  const r = applyOps(b, [{ op: 'add', section: 'competitors', text: 'rover is the market leader', source: 'user' }]);
  assert.equal(r.changed, true);
  assert.equal(r.brain.sections.competitors[0].source, 'user');
  assert.equal(r.brain.sections.competitors.length, 1);
});

test('a full section evicts the oldest agent fact, never a user fact', () => {
  let b = add(emptyBrain(), 'competitors', 'user-stated competitor', 'user');
  for (let i = 0; i < MAX_FACTS_PER_SECTION - 1; i++) b = add(b, 'competitors', `agent competitor ${i}`);
  assert.equal(b.sections.competitors.length, MAX_FACTS_PER_SECTION);
  b = add(b, 'competitors', 'one more agent competitor');
  assert.equal(b.sections.competitors.length, MAX_FACTS_PER_SECTION);
  assert.ok(b.sections.competitors.some((f) => f.text === 'user-stated competitor'));
  assert.ok(!b.sections.competitors.some((f) => f.text === 'agent competitor 0'));
});

test('a section full of user facts refuses further additions', () => {
  let b = emptyBrain();
  for (let i = 0; i < MAX_FACTS_PER_SECTION; i++) b = add(b, 'idea', `user fact ${i}`, 'user');
  const r = applyOps(b, [{ op: 'add', section: 'idea', text: 'extra', source: 'agent' }]);
  assert.equal(r.changed, false);
});

test('remove deletes by id; unknown ids are reported, not thrown', () => {
  const b = add(emptyBrain(), 'idea', 'Something wrong');
  const id = b.sections.idea[0].id;
  assert.equal(applyOps(b, [{ op: 'remove', id }]).brain.sections.idea.length, 0);
  const miss = applyOps(b, [{ op: 'remove', id: 'nope' }]);
  assert.equal(miss.changed, false);
  assert.match(miss.notes[0], /no fact/);
});

test('open questions dedupe and can be resolved', () => {
  let b = applyOps(emptyBrain(), [{ op: 'ask', text: 'What is the budget?' }]).brain;
  b = applyOps(b, [{ op: 'ask', text: 'what is the budget' }]).brain;
  assert.equal(b.openQuestions.length, 1);
  b = applyOps(b, [{ op: 'resolve', id: b.openQuestions[0].id }]).brain;
  assert.equal(b.openQuestions.length, 0);
});

test('facts are length-capped and control characters stripped', () => {
  const r = applyOps(emptyBrain(), [{ op: 'add', section: 'idea', text: `a\u0000b${'x'.repeat(1000)}`, source: 'user' }]);
  const t = r.brain.sections.idea[0].text;
  assert.ok(t.length <= MAX_FACT_CHARS);
  assert.ok(!t.includes('\u0000'));
});

test('sanitizeBrain drops unknown sections and junk, and survives garbage', () => {
  assert.equal(sanitizeBrain(null), null);
  assert.equal(sanitizeBrain('x'), null);
  const b = sanitizeBrain({
    rev: 3,
    sections: { idea: [{ text: 'ok', source: 'user' }, { text: '' }, 7], hacked: [{ text: 'no' }] },
    openQuestions: [{ text: 'Is this real?' }, null],
  })!;
  assert.equal(b.rev, 3);
  assert.equal(b.sections.idea.length, 1);
  assert.equal(b.sections.idea[0].source, 'user');
  assert.equal(b.openQuestions.length, 1);
  assert.ok(!('hacked' in b.sections));
});

test('summary lists user facts first, marks agent findings, and stays under the cap', () => {
  let b = add(emptyBrain(), 'competitors', 'Rover', 'agent');
  b = add(b, 'competitors', 'Wag', 'user');
  const s = summarizeBrain(b);
  assert.ok(s.indexOf('Wag') < s.indexOf('Rover'));
  assert.match(s, /Rover \(agent finding, unconfirmed\)/);
  assert.doesNotMatch(s, /Wag \(agent/);
  for (let i = 0; i < 30; i++) b = add(b, 'audience', `fact number ${i} ${'y'.repeat(300)}`);
  assert.ok(summarizeBrain(b, 500).length <= 500);
});
