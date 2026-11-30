import 'server-only';
import { clerkClient } from '@clerk/nextjs/server';
import { CLERK_PLAN_SLUGS } from '@/store/planStore';

/** True when the signed-in user has an active Desktop (BYOK) subscription in Clerk Billing. */
export async function userHasDesktopPlan(userId: string): Promise<boolean> {
  try {
    const client = await clerkClient();
    const sub = await client.billing.getUserBillingSubscription(userId);
    return (sub.subscriptionItems ?? []).some(
      (i) => i.plan?.slug === CLERK_PLAN_SLUGS.desktop && (i.status === 'active' || i.status === 'past_due'),
    );
  } catch {
    return false; // can't verify: do not hand out the installer
  }
}
