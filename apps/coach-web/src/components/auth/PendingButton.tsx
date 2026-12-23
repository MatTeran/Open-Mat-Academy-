'use client';

import { useFormStatus } from 'react-dom';

/** Shows that a tap worked and ignores extra taps while it finishes. */
export function PendingButton({
  children,
  pendingLabel,
  className,
}: {
  children: React.ReactNode;
  pendingLabel: string;
  className: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-live="polite" className={`${className} disabled:opacity-70`}>
      {pending ? pendingLabel : children}
    </button>
  );
}
