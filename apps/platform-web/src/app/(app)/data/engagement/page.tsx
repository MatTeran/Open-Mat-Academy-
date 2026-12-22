import { BarChart } from '@/components/ops/BarChart';
import { LoadError } from '@/components/ops/Notice';
import { KpiCard, PageHeader, SectionCard } from '@/components/ui/Primitives';
import { requirePlatformSession } from '@/lib/auth/session';
import { academyStats, dailyCheckins } from '@/lib/services/ops';

export default async function EngagementPage() {
  await requirePlatformSession();
  const [daily, stats] = await Promise.all([dailyCheckins(60), academyStats()]);
  if (!daily.ok) return <LoadError message={daily.error} />;
  const last30 = daily.data.slice(-30);
  const last7 = daily.data.slice(-7);
  const total = (d: typeof last30) => d.reduce((t, x) => t + x.checkins, 0);
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((name, i) => ({
    x: name,
    y: last30.filter((d) => new Date(`${d.day}T12:00:00`).getDay() === i).reduce((t, d) => t + d.checkins, 0),
  }));
  const members = stats.ok ? stats.data.reduce((t, a) => t + a.members, 0) : 0;
  const active = stats.ok ? stats.data.reduce((t, a) => t + a.activeMembers30, 0) : 0;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Data" title="Engagement" description="How often members are actually training, based on real check-ins." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Check-ins (7 days)" value={total(last7)} />
        <KpiCard label="Check-ins (30 days)" value={total(last30)} />
        <KpiCard label="Members who trained (30d)" value={active} hint={members ? `of ${members} members` : undefined} />
        <KpiCard label="Visits per active member" value={active ? (total(last30) / active).toFixed(1) : '—'} hint="last 30 days" />
      </div>
      <SectionCard title="Daily check-ins — last 60 days">
        <BarChart label="Check-ins per day" data={daily.data.map((d) => ({ x: d.day.slice(5), y: d.checkins }))} />
      </SectionCard>
      <SectionCard title="Busiest days of the week (last 30 days)">
        <BarChart label="Check-ins by weekday" data={weekdays} />
      </SectionCard>
    </div>
  );
}
