import Link from 'next/link';

import { LoadError, Notice, ghostButtonClass, type SearchParams } from '@/components/ops/Notice';
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui/Primitives';
import { archiveAnnouncementAction } from '@/lib/actions/ops';
import { requirePlatformSession } from '@/lib/auth/session';
import { formatDate, readTable } from '@/lib/services/ops';

type Row = {
  id: string;
  title: string;
  body: string;
  category: string;
  audience: string;
  status: string;
  author_name: string;
  academy_id: string;
  published_at: string | null;
  created_at: string;
  academies: { name: string } | null;
};

export default async function ContentPage({ searchParams }: { searchParams?: SearchParams }) {
  const session = await requirePlatformSession();
  const params = (await searchParams) ?? {};
  const result = await readTable<Row>('announcements', { select: '*, academies(name)', order: 'created_at', limit: 200 });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform"
        title="Content"
        description="Announcements gyms post to their members. You can archive anything inappropriate — it disappears from the apps."
      />
      <Notice ok={params.ok} error={params.error} />
      {!result.ok ? (
        <LoadError message={result.error} />
      ) : result.data.length === 0 ? (
        <EmptyState title="No announcements yet" description="When a gym posts an announcement it shows up here." />
      ) : (
        <ul className="space-y-3">
          {result.data.map((a) => (
            <li key={a.id} className="rounded-card border border-line bg-panel p-5 shadow-soft">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-2xl">
                  <p className="font-medium text-ink">{a.title}</p>
                  <p className="mt-1 text-sm text-mute">{a.body}</p>
                  <p className="mt-2 text-xs text-mute">
                    <Link href={`/academies/${a.academy_id}`} className="hover:underline">{a.academies?.name ?? a.academy_id}</Link>
                    {' · '}{a.author_name} · {a.category} · for {a.audience} · {formatDate(a.published_at ?? a.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={a.status === 'published' ? 'live' : a.status} />
                  {session.canMutateTenants && a.status !== 'archived' ? (
                    <form action={archiveAnnouncementAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="academyId" value={a.academy_id} />
                      <button className={ghostButtonClass}>Archive</button>
                    </form>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
