import { UsersTable } from '@/components/ops/OpsTables';
import { LoadError } from '@/components/ops/Notice';
import { KpiCard, PageHeader } from '@/components/ui/Primitives';
import { requirePlatformSession } from '@/lib/auth/session';
import { listUsers } from '@/lib/services/ops';

export default async function UsersPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string }>;
}) {
  await requirePlatformSession();
  const { q } = (await searchParams) ?? {};
  const result = await listUsers();
  const rows = result.ok
    ? q
      ? result.data.filter((u) => u.email.toLowerCase().includes(q.toLowerCase()) || u.fullName.toLowerCase().includes(q.toLowerCase()))
      : result.data
    : [];
  const all = result.ok ? result.data : [];
  const real = all.filter((u) => !u.isSample);
  const week = Date.now() - 7 * 86400000;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="People"
        title="Users"
        description="Everyone with a My Gi account, which gyms they belong to, and their belt. Private coach notes never show here."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Real accounts" value={real.length} />
        <KpiCard label="Signed in this week" value={real.filter((u) => u.lastSignInAt && new Date(u.lastSignInAt).getTime() > week).length} />
        <KpiCard label="Not in a gym yet" value={real.filter((u) => u.memberships.length === 0).length} hint="Signed up but haven't joined a gym" />
        <KpiCard label="Sample people" value={all.length - real.length} hint="From the 209 Jiu Jitsu sample gym" />
      </div>
      {q ? <p className="text-sm text-mute">Showing results for “{q}”.</p> : null}
      {result.ok ? <UsersTable rows={rows} /> : <LoadError message={result.error} />}
    </div>
  );
}
