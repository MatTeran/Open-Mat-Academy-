import { LoadError, Notice, buttonClass, ghostButtonClass, inputClass, type SearchParams } from '@/components/ops/Notice';
import { EmptyState, PageHeader, SectionCard, StatusBadge } from '@/components/ui/Primitives';
import { createNotificationAction, markNotificationsReadAction } from '@/lib/actions/ops';
import { requirePlatformSession } from '@/lib/auth/session';
import { academyStats, formatDate, readTable } from '@/lib/services/ops';

type Row = { id: string; title: string; body: string | null; severity: string; academy_id: string | null; is_read: boolean; created_at: string };

export default async function NotificationsPage({ searchParams }: { searchParams?: SearchParams }) {
  const session = await requirePlatformSession();
  const params = (await searchParams) ?? {};
  const [result, stats] = await Promise.all([
    readTable<Row>('platform_notifications', { order: 'created_at', limit: 200 }),
    academyStats(),
  ]);
  const gyms = stats.ok ? stats.data : [];
  const name = (id: string | null) => (id ? gyms.find((g) => g.id === id)?.name ?? id : 'All of My Gi');

  // Things that need attention right now, computed from live data.
  const alerts: { title: string; severity: string }[] = [];
  for (const g of gyms) {
    if (g.pending > 0) alerts.push({ title: `${g.name}: ${g.pending} member(s) waiting to be let in`, severity: 'info' });
    if (g.coaches === 0) alerts.push({ title: `${g.name} has no owner or coaches yet`, severity: 'warning' });
    if (g.classesNext30 === 0) alerts.push({ title: `${g.name} has no classes scheduled in the next 30 days`, severity: 'warning' });
    if (g.subscriptionStatus === 'past_due') alerts.push({ title: `${g.name} payment is past due`, severity: 'critical' });
  }

  const rows = result.ok ? result.data : [];
  const unread = rows.filter((r) => !r.is_read).length;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Platform" title="Notifications" description="Things that need your attention, plus notes you post for the team." />
      <Notice ok={params.ok} error={params.error} />
      <SectionCard title="Needs attention now">
        {alerts.length === 0 ? (
          <p className="text-sm text-mute">All clear — nothing needs attention.</p>
        ) : (
          <ul className="space-y-2">
            {alerts.map((a) => (
              <li key={a.title} className="flex items-center gap-3 text-sm">
                <StatusBadge status={a.severity === 'critical' ? 'at_risk' : a.severity === 'warning' ? 'watch' : 'info'} />
                {a.title}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <SectionCard
        title={`Team notifications${unread ? ` (${unread} unread)` : ''}`}
        action={
          session.canMutateTenants && unread ? (
            <form action={markNotificationsReadAction}><button className={ghostButtonClass}>Mark all read</button></form>
          ) : null
        }
      >
        {!result.ok ? (
          <LoadError message={result.error} />
        ) : rows.length === 0 ? (
          <EmptyState title="No notifications" description="Post one below to leave a note for the team." />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className={`flex items-start justify-between gap-4 py-3 ${r.is_read ? 'opacity-60' : ''}`}>
                <div>
                  <p className="font-medium text-ink">{r.title}</p>
                  {r.body ? <p className="mt-1 text-sm text-mute">{r.body}</p> : null}
                  <p className="mt-1 text-xs text-mute">{name(r.academy_id)} · {formatDate(r.created_at, true)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.severity} />
                  {!r.is_read && session.canMutateTenants ? (
                    <form action={markNotificationsReadAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className={ghostButtonClass}>Read</button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      {session.canMutateTenants ? (
        <SectionCard title="Post a notification">
          <form action={createNotificationAction} className="grid gap-3 md:grid-cols-2">
            <input name="title" required placeholder="Title" className={inputClass} />
            <select name="academyId" defaultValue="" className={inputClass}>
              <option value="">All of My Gi</option>
              {gyms.map((g) => (<option key={g.id} value={g.id}>{g.name}</option>))}
            </select>
            <textarea name="body" rows={2} placeholder="Details (optional)" className={`${inputClass} md:col-span-2`} />
            <div className="flex items-center gap-3">
              <select name="severity" defaultValue="info" className={inputClass}>
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>
              <button className={buttonClass}>Post</button>
            </div>
          </form>
        </SectionCard>
      ) : null}
    </div>
  );
}
