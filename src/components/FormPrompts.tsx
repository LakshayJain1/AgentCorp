'use client';

import { useState } from 'react';
import { ListChecks } from 'lucide-react';
import { useQuestionStore, type UserForm } from '@/engine/questions';
import { useGameStore } from '@/store/gameStore';
import type { FormAnswer, FormQuestion } from '@/lib/questionnaire';
import PromptModal from '@/components/PromptModal';

interface Draft { chosen: string[]; other: string; skipped: boolean }
const EMPTY: Draft = { chosen: [], other: '', skipped: false };

/** What this draft answers with: the typed text wins for single choice; multi keeps both. */
function toValues(q: FormQuestion, d: Draft): string[] {
  const other = d.other.trim();
  if (q.kind === 'text') return other ? [other] : [];
  if (q.kind === 'single') return other ? [other] : d.chosen.slice(0, 1);
  return other ? [...d.chosen, other] : d.chosen;
}

function FormModal({ form }: { form: UserForm }) {
  const submit = useQuestionStore((s) => s.submitForm);
  const skipForm = useQuestionStore((s) => s.skipForm);
  const agent = useGameStore((s) => s.agents.find((a) => a.id === form.agentId));
  const addUserMessage = useGameStore((s) => s.addUserMessage);
  const [step, setStep] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  const total = form.questions.length;
  const q = form.questions[step];
  const d = drafts[q.id] ?? EMPTY;
  const patch = (next: Partial<Draft>) => setDrafts((all) => ({ ...all, [q.id]: { ...(all[q.id] ?? EMPTY), ...next, skipped: false } }));
  const answered = toValues(q, d).length > 0;
  const last = step === total - 1;

  const pick = (opt: string) => {
    if (q.kind === 'single') patch({ chosen: [opt], other: '' });
    else patch({ chosen: d.chosen.includes(opt) ? d.chosen.filter((c) => c !== opt) : [...d.chosen, opt] });
  };

  const finish = (override?: { id: string; skipped: boolean }) => {
    const answers: FormAnswer[] = form.questions.map((fq) => {
      const dd = drafts[fq.id] ?? EMPTY;
      const skipped = (override && override.id === fq.id && override.skipped) || dd.skipped;
      const values = skipped ? [] : toValues(fq, dd);
      return { id: fq.id, values, skipped: skipped || values.length === 0 };
    });
    // The answers are part of the conversation, like anything else the user says.
    const said = answers.filter((a) => !a.skipped);
    if (said.length > 0) {
      addUserMessage(said.map((a) => `${form.questions.find((fq) => fq.id === a.id)?.prompt}\n→ ${a.values.join('; ')}`).join('\n\n'));
    }
    submit(form.id, answers);
  };

  const next = (skip: boolean) => {
    if (skip) setDrafts((all) => ({ ...all, [q.id]: { ...EMPTY, skipped: true } }));
    if (last) finish({ id: q.id, skipped: skip });
    else setStep(step + 1);
  };

  return (
    <PromptModal label={form.title} testId="form-modal" wide onEscape={() => skipForm(form.id)}>
      <div className="p-5 overflow-y-auto">
        <div className="flex items-center gap-2 mb-1">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-400/20 to-indigo-400/20 flex items-center justify-center">
            <ListChecks className="w-4 h-4 text-sky-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-navy truncate">{form.title}</h2>
            <p className="text-[11px] text-navy/45">{agent ? `${agent.name} would like to know` : 'Your team would like to know'}</p>
          </div>
          <span className="ml-auto text-[11px] font-semibold text-navy/45 shrink-0" data-testid="form-progress">{step + 1} of {total}</span>
        </div>
        <div className="flex gap-1 my-3" aria-hidden>
          {form.questions.map((fq, i) => (
            <div key={fq.id} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-sky-400' : 'bg-navy/10'}`} />
          ))}
        </div>

        {step === 0 && form.intro && <p className="text-xs text-navy/55 mb-3">{form.intro}</p>}
        <p className="text-sm font-medium text-navy" data-testid="form-prompt">{q.prompt}</p>
        {q.kind === 'multi' && <p className="text-[11px] text-navy/40 mt-0.5">Pick all that apply</p>}

        {q.kind !== 'text' && (
          <div className="mt-3 flex flex-col gap-1.5" role={q.kind === 'single' ? 'radiogroup' : 'group'}>
            {q.options.map((opt) => {
              const on = d.chosen.includes(opt) && !(q.kind === 'single' && d.other.trim());
              return (
                <button
                  key={opt}
                  type="button"
                  role={q.kind === 'single' ? 'radio' : 'checkbox'}
                  aria-checked={on}
                  onClick={() => pick(opt)}
                  className={`text-left px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    on ? 'border-sky-400/60 bg-sky-400/15 text-navy' : 'border-navy/10 bg-white/[0.04] hover:bg-white/10 text-navy/80'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        )}

        {q.kind === 'text' ? (
          <textarea
            autoFocus
            value={d.other}
            onChange={(e) => patch({ other: e.target.value })}
            placeholder={q.placeholder ?? 'Type your answer…'}
            aria-label={q.prompt}
            rows={3}
            className="mt-3 w-full bg-black/20 border border-navy/10 rounded-xl px-3 py-2 text-xs text-navy placeholder:text-navy/30 focus:outline-none focus:border-white/25 resize-none"
          />
        ) : (
          <input
            value={d.other}
            onChange={(e) => patch({ other: e.target.value })}
            placeholder="Something else…"
            aria-label="Another answer"
            className="mt-2 w-full bg-black/20 border border-navy/10 rounded-xl px-3 py-1.5 text-xs text-navy placeholder:text-navy/30 focus:outline-none focus:border-white/25"
          />
        )}
      </div>

      <div className="flex items-center gap-2 px-5 py-3 border-t border-navy/10">
        <button
          type="button"
          onClick={() => skipForm(form.id)}
          className="text-[11px] font-medium text-navy/40 hover:text-navy/70 cursor-pointer"
          title="Skip every question and let the team decide"
        >
          Skip all
        </button>
        <div className="ml-auto flex gap-2">
          {step > 0 && (
            <button type="button" onClick={() => setStep(step - 1)} className="px-3 py-1.5 text-xs font-medium text-navy/60 border border-navy/10 rounded-xl hover:bg-white/10 cursor-pointer">
              Back
            </button>
          )}
          <button type="button" onClick={() => next(true)} className="px-3 py-1.5 text-xs font-medium text-navy/60 border border-navy/10 rounded-xl hover:bg-white/10 cursor-pointer" title="Let the team decide and note what it assumed">
            Not sure
          </button>
          <button
            type="button"
            onClick={() => next(false)}
            disabled={!answered}
            className="px-4 py-1.5 text-xs font-medium bg-black text-white rounded-full hover:bg-[#121212] shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-default"
          >
            {last ? 'Submit' : 'Next'}
          </button>
        </div>
      </div>
    </PromptModal>
  );
}

/** Open questionnaires from agents: shown one at a time as a pop-up over the workspace. */
export default function FormPrompts() {
  const forms = useQuestionStore((s) => s.forms);
  const first = forms[0];
  if (!first) return null;
  return <FormModal key={first.id} form={first} />;
}
