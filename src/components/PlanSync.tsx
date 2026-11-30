'use client';

import { useEffect } from 'react';
import { useClerk, useUser } from '@clerk/nextjs';
import { CLERK_PLAN_SLUGS, usePlanStore, type PlanId } from '@/store/planStore';

/**
 * Mirrors the user's Clerk Billing plan into the plan store so synchronous checks (planBlock) can use it.
 *
 * It asks Clerk for the user's subscription directly instead of reading `has({ plan })`: that reads the session
 * token, which describes the active organization's plan when the session has one, not the person's own plan.
 */
export default function PlanSync() {
  const clerk = useClerk();
  const { isLoaded, isSignedIn } = useUser();
  const syncPlan = usePlanStore((s) => s.syncPlan);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let cancelled = false;

    const refresh = async () => {
      try {
        const sub = await clerk.billing.getSubscription({});
        if (cancelled) return;
        const slugs = (sub.subscriptionItems ?? [])
          .filter((i) => i.status === 'active' || i.status === 'past_due')
          .map((i) => i.plan?.slug);
        const plan: PlanId = slugs.includes(CLERK_PLAN_SLUGS.desktop)
          ? 'desktop'
          : slugs.includes(CLERK_PLAN_SLUGS.pro)
            ? 'pro'
            : 'free';
        syncPlan(plan);
      } catch {
        /* billing unavailable: keep whatever plan we had */
      }
    };

    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    const timer = setInterval(refresh, 10_000); // picks up a purchase made in the pricing table
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      clearInterval(timer);
    };
  }, [isLoaded, isSignedIn, clerk, syncPlan]);

  return null;
}
