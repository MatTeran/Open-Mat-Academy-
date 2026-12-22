import { CoachesTable } from '@/components/ops/OpsTables';
import { LoadError } from '@/components/ops/Notice';
import { KpiCard, PageHeader } from '@/components/ui/Primitives';
import { requirePlatformSession } from '@/lib/auth/session';
import { listCoaches } from '@/lib/services/ops';

export default async function CoachesPage() {
  await requirePlatformSession();
  const result = await listCoaches();
  const rows = result.ok ? result.data : [];
  const gyms = new Set(rows.map((r) => r.academyId));
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="People"
        title="Coaches"
        description="Owners, managers and coaches at every gym, with how many classes they teach."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Staff accounts" value={rows.length} />
        <KpiCard label="Owners" value={rows.filter((r) => r.role === 'owner').length} />
        <KpiCard label="Gyms with staff" value={gyms.size} />
        <KpiCard label="Classes taught (30 days)" value={rows.reduce((t, r) => t + r.classesLast30, 0)} />
      </div>
      {result.ok ? <CoachesTable rows={rows} /> : <LoadError message={result.error} />}
    </div>
  );
}
