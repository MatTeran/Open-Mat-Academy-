import { HealthTable } from '@/components/ops/OpsTables';
import { LoadError } from '@/components/ops/Notice';
import { KpiCard, PageHeader, SectionCard } from '@/components/ui/Primitives';
import { requirePlatformSession } from '@/lib/auth/session';
import { academyHealth, academyStats } from '@/lib/services/ops';

export default async function AcademyHealthPage() {
  await requirePlatformSession();
  const stats = await academyStats();
  if (!stats.ok) return <LoadError message={stats.error} />;
  const rows = stats.data.map((x) => ({ ...x, ...academyHealth(x) })).sort((a, b) => a.score - b.score);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Data"
        title="Academy Health"
        description="A 0–100 score for each gym, so you can call the ones that need help first. Lowest scores are at the top."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Healthy (70+)" value={rows.filter((r) => r.label === 'healthy').length} />
        <KpiCard label="Watch (40–69)" value={rows.filter((r) => r.label === 'watch').length} />
        <KpiCard label="At risk (under 40)" value={rows.filter((r) => r.label === 'at_risk').length} />
      </div>
      <HealthTable rows={rows} />
      <SectionCard title="How the score works">
        <ul className="space-y-1 text-sm text-mute">
          <li>Up to 35 — check-ins per member in the last 30 days (about 5 each = full marks)</li>
          <li>Up to 25 — share of members who trained at least once in 30 days</li>
          <li>Up to 15 — classes scheduled for the next 30 days</li>
          <li>10 — has an owner or coaches · up to 10 — setup finished · 5 — check-ins holding steady</li>
        </ul>
      </SectionCard>
    </div>
  );
}
