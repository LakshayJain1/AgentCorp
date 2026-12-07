/** Questionnaire store + brain recording + approvals risk classes. No model. Run: npm run test:store */
import test from 'node:test';
import assert from 'node:assert/strict';

const { useQuestionStore, askUserForm } = await import('../src/engine/questions.ts');
const { askFormAndRemember } = await import('../src/engine/forms.ts');
const { useBrandBrainStore } = await import('../src/store/brandBrainStore.ts');
const { useApprovalStore, requestApproval } = await import('../src/engine/approvals.ts');
const { parseFormQuestions } = await import('../src/lib/questionnaire.ts');
const { emptyBrain } = await import('../src/lib/brandBrain.ts');

const questions = parseFormQuestions([
  { prompt: 'Who is it for?', kind: 'single', options: ['Consumers', 'Businesses'], section: 'audience' },
  { prompt: 'Who do you compete with?', kind: 'text', section: 'competitors' },
]);

test('submitting a form resolves the asker with normalised answers', async () => {
  const p = askUserForm({ taskId: 't1', title: 'T', questions });
  const id = useQuestionStore.getState().forms[0].id;
  useQuestionStore.getState().submitForm(id, [{ id: 'q1', values: ['Consumers'], skipped: false }]);
  const answers = (await p)!;
  assert.equal(answers.length, 2);
  assert.deepEqual(answers[0].values, ['Consumers']);
  assert.equal(answers[1].skipped, true);
  assert.equal(useQuestionStore.getState().forms.length, 0);
});

test('aborting or cancelling a task resolves a form with null and leaves nothing on screen', async () => {
  const ctrl = new AbortController();
  const a = askUserForm({ taskId: 't2', title: 'T', questions }, ctrl.signal);
  ctrl.abort();
  assert.equal(await a, null);
  const b = askUserForm({ taskId: 't3', title: 'T', questions });
  useQuestionStore.getState().cancelForTask('t3');
  assert.equal(await b, null);
  assert.equal(useQuestionStore.getState().forms.length, 0);
});

test('answers are saved to the brand brain: answered as user facts, skipped as open questions', async () => {
  useBrandBrainStore.setState({ orgId: '', brain: emptyBrain(), readOnly: false, status: 'idle' });
  const p = askFormAndRemember({ taskId: 't4', title: 'T', questions });
  const id = useQuestionStore.getState().forms[0].id;
  useQuestionStore.getState().submitForm(id, [{ id: 'q1', values: ['Businesses'], skipped: false }, { id: 'q2', values: [], skipped: true }]);
  const out = (await p)!;
  assert.match(out.text, /Businesses/);
  const brain = useBrandBrainStore.getState().brain;
  assert.equal(brain.sections.audience[0].text, 'Businesses');
  assert.equal(brain.sections.audience[0].source, 'user');
  assert.equal(brain.openQuestions[0].text, 'Who do you compete with?');
});

test('skipping the whole form leaves every question to the agent', async () => {
  const p = askUserForm({ taskId: 't5', title: 'T', questions });
  useQuestionStore.getState().skipForm(useQuestionStore.getState().forms[0].id);
  assert.ok((await p)!.every((a) => a.skipped));
});

test('a read-only brain refuses writes', () => {
  useBrandBrainStore.setState({ orgId: '', brain: emptyBrain(), readOnly: true, status: 'idle' });
  const r = useBrandBrainStore.getState().apply([{ op: 'add', section: 'idea', text: 'Should not land', source: 'user' }]);
  assert.equal(r.changed, false);
  assert.equal(useBrandBrainStore.getState().brain.sections.idea.length, 0);
});

test('plan approvals are never auto-approved by "always allow", and "always" is never remembered for them', async () => {
  useApprovalStore.setState({ pending: [], always: new Set(['plan:x']) });
  const p = requestApproval({ taskId: 'a', key: 'plan:x', title: 'Plan', detail: '', risk: 'plan', items: ['one'] });
  const pending = useApprovalStore.getState().pending;
  assert.equal(pending.length, 1, 'a plan must still ask even if its key is in the always set');
  useApprovalStore.getState().decide(pending[0].id, 'allow_always');
  assert.equal(await p, 'allow_always');
  assert.equal(useApprovalStore.getState().always.has('plan:x'), true); // untouched pre-seeded entry...
  const again = requestApproval({ taskId: 'a', key: 'plan:y', title: 'Plan', detail: '', risk: 'plan' });
  useApprovalStore.getState().decide(useApprovalStore.getState().pending[0].id, 'allow_always');
  await again;
  assert.equal(useApprovalStore.getState().always.has('plan:y'), false, 'a plan decision must not be remembered');
});
