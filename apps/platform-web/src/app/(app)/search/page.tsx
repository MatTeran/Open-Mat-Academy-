import Link from 'next/link';

import { LoadError, buttonClass, inputClass } from '@/components/ops/Notice';
import { EmptyState, PageHeader } from '@/components/ui/Primitives';
import { requirePlatformSession } from '@/lib/auth/session';
import { searchPlatform } from '@/lib/services/ops';

const KIND_LABEL: Record<string, string> = { academy: 'Gym', organization: 'Organization', person: 'Person' };

export default async function SearchPage({ searchParams }: { searchParams?: Promise<{ q?: string }> }) {
  await requirePlatformSession();
  const q = ((await searchParams) ?? {}).q ?? '';
  const result = await searchPlatform(q);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Operations" title="Search" description="Find any gym, organization or person. You can also paste a gym's join code." />
      <form className="flex gap-3">
        <input name="q" defaultValue={q} autoFocus placeholder="Name, email, or join code" className={`${inputClass} w-full max-w-md`} />
        <button className={buttonClass}>Search</button>
      </form>
      {!result.ok ? (
        <LoadError message={result.error} />
      ) : q.trim().length < 2 ? (
        <p className="text-sm text-mute">Type at least 2 letters.</p>
      ) : result.data.length === 0 ? (
        <EmptyState title="Nothing found" description={`No gym, organization or person matches “${q}”.`} />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-panel shadow-soft">
          {result.data.map((hit) => (
            <li key={hit.id}>
              <Link href={hit.href} className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-ivory/70">
                <div>
                  <p className="font-medium text-ink">{hit.title}</p>
                  <p className="text-xs text-mute">{hit.subtitle}</p>
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-bronze">{KIND_LABEL[hit.kind] ?? hit.kind}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
