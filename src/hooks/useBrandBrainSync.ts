'use client';

import { useEffect } from 'react';
import { useGameStore } from '@/store/gameStore';
import { useBrandBrainStore } from '@/store/brandBrainStore';

/** Loads the brand brain for the current org, and reloads it if the org id is rotated. */
export function useBrandBrainSync() {
  const isInitialized = useGameStore((s) => s.isInitialized);
  const orgId = useGameStore((s) => s.orgId);

  useEffect(() => {
    if (!isInitialized || !orgId) return;
    void useBrandBrainStore.getState().hydrate(orgId);
  }, [isInitialized, orgId]);
}
