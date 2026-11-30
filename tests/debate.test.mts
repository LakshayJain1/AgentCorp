import test from 'node:test';
import assert from 'node:assert/strict';
import { debateFailures, contestable } from '../src/engine/debate.ts';

const crit = (id: string, kind: 'check' | 'file' | 'llm', passed: boolean | null = false) => ({ id, text: `crit ${id}`, kind, passed, evidence: 'missing' });
const scripted = (worker: unknown, reviewer?: unknown) => async (req: { system: string }) =>
  JSON.stringify(req.system.includes('author of a deliverable') ? worker : reviewer ?? {});

test('only failed judged criteria are contestable', () => {
  const r = [crit('c1', 'check'), crit('c2', 'llm'), crit('c3', 'llm', true), crit('c4', 'file')];
  assert.deepEqual(contestable(r).map((c) => c.id), ['c2']);
});

test('QA concedes a well-argued dispute', async () => {
  const out = await debateFailures([crit('c1', 'llm')], 'doc', 't', scripted(
    { responses: [{ id: 'c1', stance: 'dispute', argument: 'Section 2 lists the three risks explicitly.' }] },
    { rulings: [{ id: 'c1', concede: true, reason: 'Section 2 does list them' }] }));
  assert.equal(out.changed, true);
  assert.equal(out.results[0].passed, true);
  assert.equal(out.turns[0].outcome, 'conceded');
});

test('QA holds when unconvinced, and mechanical failures are never argued', async () => {
  const out = await debateFailures([crit('c1', 'llm'), crit('c2', 'check')], 'doc', 't', scripted(
    { responses: [{ id: 'c1', stance: 'dispute', argument: 'It is obviously fine, trust me on this one.' }, { id: 'c2', stance: 'dispute', argument: 'The tests really do pass here.' }] },
    { rulings: [{ id: 'c1', concede: false, reason: 'no evidence in text' }] }));
  assert.equal(out.changed, false);
  assert.equal(out.turns.length, 1);
  assert.equal(out.turns[0].outcome, 'upheld');
  assert.equal(out.results[1].passed, false);
});

test('accepting, garbage replies, and a dead model all leave the rejection standing', async () => {
  const a = await debateFailures([crit('c1', 'llm')], 'doc', 't', scripted({ responses: [{ id: 'c1', stance: 'fix', argument: '' }] }));
  assert.equal(a.turns[0].outcome, 'accepted');
  const b = await debateFailures([crit('c1', 'llm')], 'doc', 't', async () => 'not json');
  assert.equal(b.changed, false);
  const c = await debateFailures([crit('c1', 'llm')], 'doc', 't', async () => null);
  assert.equal(c.results[0].passed, false);
});

test('a short dispute is ignored', async () => {
  const out = await debateFailures([crit('c1', 'llm')], 'doc', 't', scripted({ responses: [{ id: 'c1', stance: 'dispute', argument: 'nah' }] }));
  assert.equal(out.turns[0].outcome, 'accepted');
});
