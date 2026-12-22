import Link from 'next/link';

/** Friendly stand-in when a page's live data could not be loaded. */
export function DataUnavailable({
  title,
  retryHref,
}: {
  title: string;
  retryHref: string;
}) {
  return (
    <div className="space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-card">
      <h1 className="font-display text-2xl text-white">{title}</h1>
      <p className="text-base text-mute">
        We couldn&apos;t load this page just now. Check your internet connection and try again.
        If it keeps happening, sign out and sign back in.
      </p>
      <Link
        href={retryHref}
        className="inline-block rounded-xl bg-gold px-4 py-3 text-base font-semibold text-ink hover:bg-gold-bright"
      >
        Try again
      </Link>
    </div>
  );
}
