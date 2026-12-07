import { askUserForm } from './questions';
import { useBrandBrainStore } from '@/store/brandBrainStore';
import { answersToOps, formatAnswers, type FormAnswer, type FormQuestion } from '@/lib/questionnaire';

export interface FormOutcome {
  answers: FormAnswer[];
  /** Transcript of the answers, ready to hand to an agent. */
  text: string;
}

/**
 * Show the user a questionnaire, wait, and record what they said in the brand
 * brain (answered questions become user-confirmed facts; skipped ones become
 * open questions). Returns null if the form was cancelled (the run was stopped).
 */
export async function askFormAndRemember(
  spec: { taskId: string; agentId?: string; title: string; intro?: string; questions: FormQuestion[] },
  signal?: AbortSignal,
): Promise<FormOutcome | null> {
  const answers = await askUserForm(spec, signal);
  if (answers === null) return null;
  const ops = answersToOps(spec.questions, answers);
  if (ops.length > 0) useBrandBrainStore.getState().apply(ops);
  return { answers, text: formatAnswers(spec.questions, answers) };
}
