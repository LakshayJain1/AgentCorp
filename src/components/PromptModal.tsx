'use client';

import { useEffect, type ReactNode } from 'react';
import { motion } from 'framer-motion';

/**
 * Shared shell for the pop-ups agents use to ask the user something (questionnaires,
 * approvals). Same look as the credential dialog. Escape calls `onEscape` if given.
 */
export default function PromptModal({
  label, children, onEscape, testId, wide,
}: { label: string; children: ReactNode; onEscape?: () => void; testId?: string; wide?: boolean }) {
  useEffect(() => {
    if (!onEscape) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onEscape(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onEscape]);

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-testid={testId}
        className={`bg-surface border border-navy/10 rounded-2xl card-shadow w-full ${wide ? 'max-w-lg' : 'max-w-md'} mx-4 max-h-[88vh] overflow-hidden flex flex-col`}
        initial={{ scale: 0.95, y: 16 }}
        animate={{ scale: 1, y: 0 }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
