export function Notice({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return (
    <div
      role="status"
      className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
        error ? 'border-danger/30 bg-danger/5 text-danger' : 'border-success/30 bg-success/5 text-success'
      }`}
    >
      {error ?? ok}
    </div>
  );
}

export function LoadError({ message }: { message: string }) {
  return (
    <div className="rounded-card border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
      Couldn&apos;t load this section: {message}
    </div>
  );
}

export const inputClass = 'rounded-lg border border-line bg-ivory px-3 py-2 text-sm';
export const buttonClass =
  'rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-panel transition hover:bg-ink-soft disabled:opacity-40';
export const ghostButtonClass =
  'rounded-lg border border-line px-3 py-1.5 text-sm text-ink transition hover:bg-ivory';

export type SearchParams = Promise<Record<string, string | undefined>>;
