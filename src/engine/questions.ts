import { create } from 'zustand';
import { normalizeAnswers, type FormAnswer, type FormQuestion } from '@/lib/questionnaire';

/**
 * Questions an agent asks the user mid-run (E3). The run sits in the "blocked"
 * state until the user answers, skips, or stops the run. Questions are not
 * persisted: if the app restarts while one is open, the run comes back as
 * "interrupted" and the agent simply asks again after Resume.
 */

export interface UserQuestion {
  id: string;
  taskId: string;
  agentId?: string;
  question: string;
  /** Optional quick-reply choices; the user can always type something else. */
  options: string[];
  createdAt: number;
}

interface Pending extends UserQuestion {
  resolve: (answer: string | null) => void;
}

/** A structured questionnaire (several questions in one modal). Resolves null if cancelled. */
export interface UserForm {
  id: string;
  taskId: string;
  agentId?: string;
  title: string;
  intro?: string;
  questions: FormQuestion[];
  createdAt: number;
}

interface PendingForm extends UserForm {
  resolve: (answers: FormAnswer[] | null) => void;
}

interface QuestionState {
  pending: Pending[];
  forms: PendingForm[];
  askForm: (f: Omit<UserForm, 'id' | 'createdAt'>, signal?: AbortSignal) => Promise<FormAnswer[] | null>;
  submitForm: (id: string, answers: FormAnswer[]) => void;
  /** Dismiss the whole form: every question is left to the agent. */
  skipForm: (id: string) => void;
  ask: (q: Omit<UserQuestion, 'id' | 'createdAt'>, signal?: AbortSignal) => Promise<string | null>;
  answer: (id: string, text: string) => void;
  cancelForTask: (taskId: string) => void;
}

let seq = 0;

export const SKIPPED_ANSWER = '(The user chose not to answer. Use your best judgment, and say in your summary what you assumed.)';

export const useQuestionStore = create<QuestionState>((set, get) => ({
  pending: [],
  forms: [],

  askForm: (f, signal) =>
    new Promise<FormAnswer[] | null>((resolve) => {
      const id = `form_${Date.now().toString(36)}_${++seq}`;
      set((s) => ({ forms: [...s.forms, { ...f, id, createdAt: Date.now(), resolve }] }));
      signal?.addEventListener('abort', () => {
        if (!get().forms.some((x) => x.id === id)) return;
        set((s) => ({ forms: s.forms.filter((x) => x.id !== id) }));
        resolve(null);
      }, { once: true });
    }),

  submitForm: (id, answers) => {
    const form = get().forms.find((x) => x.id === id);
    if (!form) return;
    set((s) => ({ forms: s.forms.filter((x) => x.id !== id) }));
    form.resolve(normalizeAnswers(form.questions, answers));
  },

  skipForm: (id) => get().submitForm(id, []),

  ask: (q, signal) =>
    new Promise<string | null>((resolve) => {
      const id = `q_${Date.now().toString(36)}_${++seq}`;
      const item: Pending = { ...q, id, createdAt: Date.now(), resolve };
      set((s) => ({ pending: [...s.pending, item] }));
      // Stopping the run must not leave an orphan question on screen.
      signal?.addEventListener('abort', () => {
        const still = get().pending.find((p) => p.id === id);
        if (!still) return;
        set((s) => ({ pending: s.pending.filter((p) => p.id !== id) }));
        resolve(null);
      }, { once: true });
    }),

  answer: (id, text) => {
    const item = get().pending.find((p) => p.id === id);
    if (!item) return;
    set((s) => ({ pending: s.pending.filter((p) => p.id !== id) }));
    item.resolve(text.trim() || SKIPPED_ANSWER);
  },

  cancelForTask: (taskId) => {
    const mine = get().pending.filter((p) => p.taskId === taskId);
    const forms = get().forms.filter((f) => f.taskId === taskId);
    if (mine.length === 0 && forms.length === 0) return;
    set((s) => ({ pending: s.pending.filter((p) => p.taskId !== taskId), forms: s.forms.filter((f) => f.taskId !== taskId) }));
    for (const p of mine) p.resolve(null);
    for (const f of forms) f.resolve(null);
  },
}));

export function askUser(q: Omit<UserQuestion, 'id' | 'createdAt'>, signal?: AbortSignal): Promise<string | null> {
  return useQuestionStore.getState().ask(q, signal);
}

export function askUserForm(f: Omit<UserForm, 'id' | 'createdAt'>, signal?: AbortSignal): Promise<FormAnswer[] | null> {
  return useQuestionStore.getState().askForm(f, signal);
}
