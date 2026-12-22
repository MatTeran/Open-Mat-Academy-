'use client';

import { useEffect } from 'react';

/** Tries to open the My Gi app right away; the button stays as a fallback. */
export function OpenAppRedirect({ href }: { href: string }) {
  useEffect(() => {
    window.location.href = href;
  }, [href]);
  return null;
}
