import { BarChart } from '@/components/ops/BarChart';
import { HealthTable } from '@/components/ops/OpsTables';
import { LoadError } from '@/components/ops/Notice';
import { KpiCard, PageHeader, SectionCard } from '@/components/ui/Primitives';
import { requirePlatformSession } from '@/lib/auth/session';
import { academyHealth, academyStats, dailyCheckins, money, readTable } from '@/lib/services/ops';

export default async function ExecutivePage() {
  await requirePlatformSession();
  const [stats, daily, subs] = await Promise.all([
    academyStats(),
    dailyCheckins(30),
    readTable<{ status: string; mrr_cents: number | null }>('academy_subscriptions', { select: 'status,mrr_cents' }),
  ]);
  if (!stats.ok) return <LoadError message={stats.error} />;
  const a = stats.data;
  const sum = (f: (x: (typeof a)[number]) => number) => a.reduce((t, x) => t + f(x), 0);
  const members = sum((x) => x.members);
  const active = sum((x) => x.activeMembers30);
  const checkins = sum((x) => x.checkinsLast30);
  const prev = sum((x) => x.checkinsPrev30);
  const mrr = subs.ok ? subs.data.filter((s) => s.status === 'active').reduce((t, s) => t + (s.mrr_cents ?? 0), 0) : 0;
  const trials = subs.ok ? subs.data.filter((s) => s.status === 'trial').length : 0;
  const rows = a.map((x) => ({ ...x, ...academyHealth(x) })).sort((p, q) => q.checkinsLast30 - p.checkinsLast30);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Data" title="Executive" description="The whole business on one page: gyms, members, training activity and revenue (last 30 days)." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Gyms" value={a.length} hint={`${a.filter((x) => x.status === 'active').length} active · ${trials} on trial`} />
        <KpiCard label="Members" value={members} hint={`${sum((x) => x.coaches)} staff`} />
        <KpiCard label="Trained in last 30 days" value={active} hint={members ? `${Math.round((active / members) * 100)}% of members` : undefined} />
        <KpiCard label="Paying MRR" value={money(mrr)} hint={`ARR ${money(mrr * 12)}`} />
      </div>
      <SectionCard title={`Check-ins: ${checkins} in the last 30 days${prev ? ` (${checkins >= prev ? '▲' : '▼'} ${Math.abs(Math.round(((checkins - prev) / prev) * 100))}% vs previous 30)` : ''}`}>
        {daily.ok ? (
          <BarChart label="Daily check-ins" data={daily.data.map((d) => ({ x: d.day.slice(5), y: d.checkins }))} />
        ) : (
          <LoadError message={daily.error} />
        )}
      </SectionCard>
      <SectionCard title="Gyms by activity">
        <HealthTable rows={rows} />
      </SectionCard>
    </div>
  );
}
