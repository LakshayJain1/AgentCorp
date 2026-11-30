'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { PricingTable } from '@clerk/nextjs';
import { FREE_RUN_LIMIT, isDesktopApp, planBlock, usePlanStore } from '@/store/planStore';

export default function PricingModal() {
  const open = usePlanStore((s) => s.pricingOpen);
  const reason = usePlanStore((s) => s.pricingReason);
  const plan = usePlanStore((s) => s.plan);
  const runsUsed = usePlanStore((s) => s.runsUsed);
  const previewDesktop = usePlanStore((s) => s.previewDesktop);
  const close = usePlanStore((s) => s.closePricing);
  const resetUsage = usePlanStore((s) => s.resetUsage);
  const setPreviewDesktop = usePlanStore((s) => s.setPreviewDesktop);

  const desktop = isDesktopApp();
  // On the desktop app without a paid plan there is nothing to go back to.
  const locked = desktop && planBlock() === 'desktop';
  const visible = open || locked;
  const dev = process.env.NODE_ENV !== 'production';

  const heading = locked
    ? 'The desktop app is a paid plan'
    : reason === 'limit'
      ? `You have used your ${FREE_RUN_LIMIT} free task runs`
      : 'Plans and pricing';
  const sub = locked
    ? 'Bring your own API key and let the team work on real files. Pick the Desktop plan to continue.'
    : reason === 'limit'
      ? 'Your team and deliverables are safe. Choose a plan to keep going.'
      : plan === 'free'
        ? `${runsUsed} of ${FREE_RUN_LIMIT} free runs used.`
        : 'You can change plan at any time.';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            role="dialog"
            aria-label="Plans and pricing"
            className="bg-surface border border-navy/10 rounded-2xl card-shadow w-full max-w-4xl my-auto"
            initial={{ scale: 0.96, y: 16 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 16 }}
          >
            <div className="flex items-start justify-between gap-4 p-6 pb-2">
              <div>
                <h2 className="text-lg font-bold text-navy">{heading}</h2>
                <p className="text-sm text-navy/60 mt-1">{sub}</p>
              </div>
              {!locked && (
                <button onClick={close} aria-label="Close" className="p-1.5 rounded-full hover:bg-navy/5 text-navy/50 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="p-6">
              <PricingTable />
            </div>

            <div className="px-6 pb-5 text-[11px] text-navy/45">
              Plans and billing are handled by Clerk. The free-run counter is local to this browser.
            </div>

            {dev && (
              <div className="px-6 pb-5 flex flex-wrap items-center gap-3 border-t border-navy/10 pt-4">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-navy/40">Preview tools</span>
                <button onClick={resetUsage} className="text-[11px] px-2.5 py-1 rounded-lg border border-navy/15 text-navy/70 hover:bg-navy/5 cursor-pointer">
                  Reset to free, 0 runs
                </button>
                <button
                  onClick={() => setPreviewDesktop(!previewDesktop)}
                  className="text-[11px] px-2.5 py-1 rounded-lg border border-navy/15 text-navy/70 hover:bg-navy/5 cursor-pointer"
                >
                  {previewDesktop ? 'Stop pretending to be the desktop app' : 'Pretend to be the desktop app'}
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
