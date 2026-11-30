import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Plans and usage limits. The plan itself comes from Clerk Billing (see PlanSync); the free-run counter is
 * still local to this browser's localStorage, so it is a preview of the limit, not server enforcement.
 *
 * Clerk Dashboard > Billing > Plans must contain these slugs: workspace_pro and desktop_byok (the built-in
 * free_user plan is the free tier).
 */

export const CLERK_PLAN_SLUGS = { pro: 'workspace_pro', desktop: 'desktop_byok' } as const;

/** Developer agents a user may spawn at onboarding: the free tier gets 1, any paid plan up to 4. */
export function maxDevSpawns(plan: PlanId): number {
  return plan === 'free' ? 1 : 4;
}

export type PlanId = 'free' | 'pro' | 'desktop';

/** Task runs a free workspace gets before the pricing plans appear. */
export const FREE_RUN_LIMIT = 1; // low on purpose for local testing; raise (6) before release

export interface PlanInfo {
  id: PlanId;
  name: string;
  price: string;
  cadence: string;
  tagline: string;
  features: string[];
}

/** Prices are placeholders for the preview. */
export const PLANS: PlanInfo[] = [
  {
    id: 'free',
    name: 'Free',
    price: '$0',
    cadence: 'forever',
    tagline: `Try the team. ${FREE_RUN_LIMIT} task runs on the shared AI key.`,
    features: [`${FREE_RUN_LIMIT} task runs`, 'Full AI team (9 agents)', 'Web workspace', 'Deliverables download'],
  },
  {
    id: 'pro',
    name: 'Workspace Pro',
    price: '$19',
    cadence: 'per month',
    tagline: 'Keep the team working in the browser.',
    features: ['Unlimited task runs', 'Web search grounding', 'Team invites', 'Linear and GitHub integrations'],
  },
  {
    id: 'desktop',
    name: 'Desktop (BYOK)',
    price: '$12',
    cadence: 'per month',
    tagline: 'The desktop app with your own API key.',
    features: ['Everything in Pro', 'Bring your own key, calls go straight to your provider', 'Agents edit real files and run commands', 'No shared-key rate limits'],
  },
];

export type PricingReason = 'manual' | 'limit' | 'desktop';

interface PlanState {
  plan: PlanId;
  runsUsed: number;
  pricingOpen: boolean;
  pricingReason: PricingReason;
  /** Preview aid (development builds only): behave as if running inside the desktop app. */
  previewDesktop: boolean;

  recordRun: () => void;
  setPlan: (p: PlanId) => void;
  /** Mirror the plan Clerk reports, without touching the pricing dialog. */
  syncPlan: (p: PlanId) => void;
  openPricing: (reason?: PricingReason) => void;
  closePricing: () => void;
  resetUsage: () => void;
  setPreviewDesktop: (on: boolean) => void;
}

export const usePlanStore = create<PlanState>()(
  persist(
    (set, get) => ({
      plan: 'free',
      runsUsed: 0,
      pricingOpen: false,
      pricingReason: 'manual',
      previewDesktop: false,

      recordRun: () => set((s) => (s.plan === 'free' ? { runsUsed: s.runsUsed + 1 } : {})),
      setPlan: (plan) => set({ plan, pricingOpen: false }),
      syncPlan: (plan) => {
        if (get().plan !== plan) set({ plan, pricingOpen: false });
      },
      openPricing: (reason = 'manual') => set({ pricingOpen: true, pricingReason: reason }),
      closePricing: () => set({ pricingOpen: false }),
      resetUsage: () => set({ runsUsed: 0, plan: 'free' }),
      setPreviewDesktop: (previewDesktop) => set({ previewDesktop }),
    }),
    {
      name: 'agentcorp-plan',
      partialize: (s) => ({ plan: s.plan, runsUsed: s.runsUsed, previewDesktop: s.previewDesktop }),
    },
  ),
);

/** True inside the Electron app (or when the dev-only preview switch is on). */
export function isDesktopApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.electronAPI) return true;
  return process.env.NODE_ENV !== 'production' && usePlanStore.getState().previewDesktop;
}

export type Block = null | 'limit' | 'desktop';

/** Why work cannot start right now, if it cannot. The desktop app is paid; the free web workspace has a run allowance. */
export function planBlock(): Block {
  const { plan, runsUsed } = usePlanStore.getState();
  if (isDesktopApp()) return plan === 'desktop' ? null : 'desktop';
  return plan === 'free' && runsUsed >= FREE_RUN_LIMIT ? 'limit' : null;
}

/** Call before starting new work: opens the pricing screen and returns true when the work must not start. */
export function blockedByPlan(): boolean {
  const b = planBlock();
  if (b) usePlanStore.getState().openPricing(b);
  return b !== null;
}
