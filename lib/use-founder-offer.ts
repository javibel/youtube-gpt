'use client';

import { useEffect, useState } from 'react';
import { FOUNDER_SEAT_LIMIT } from '@/lib/pricing';

export function useFounderOffer(enabled = true): boolean {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetch('/api/founder-offer', { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!controller.signal.aborted) {
          setActive(data?.active === true && Number.isInteger(data.seatsLeft)
            && data.seatsLeft > 0 && data.seatsLeft <= FOUNDER_SEAT_LIMIT);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setActive(false);
      });
    return () => controller.abort();
  }, [enabled]);
  return enabled && active;
}
