import { LoadError } from '@/components/ops/Notice';
import { KpiCard, PageHeader, SectionCard, StatusBadge } from '@/components/ui/Primitives';
import { requirePlatformSession } from '@/lib/auth/session';
import { formatDate, systemHealth } from '@/lib/services/ops';

export const dynamic = 'force-dynamic';

export default async function SystemHealthPage() {
  await requirePlatformSession();
  const started = Date.now();
  const result = await systemHealth();
  const latencyMs = Date.now() - started;
  const h = result.ok ? result.data : {};
  const num = (k: string) => Number(h[k] ?? 0);

  const checks: { label: string; ok: boolean; detail: string }[] = result.ok
    ? [
        { label: 'Database reachable', ok: true, detail: `Answered in ${latencyMs} ms` },
        { label: 'Database updates applied', ok: num('migrations_applied') > 0, detail: `${num('migrations_applied')} applied · latest ${String(h.latest_migration ?? '—')}` },
        { label: 'Every gym has an owner', ok: num('academies_without_owner') === 0, detail: num('academies_without_owner') ? `${num('academies_without_owner')} gym(s) without an owner` : 'Yes' },
        { label: 'No payments past due', ok: num('past_due') === 0, detail: `${num('past_due')} past due` },
        { label: 'Sign-in emails', ok: false, detail: 'Using Supabase’s built-in sender (a few emails per hour). Connect Resend before launch.' },
        { label: 'Billing', ok: false, detail: 'Stripe not connected yet. Subscriptions are managed by hand.' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Operations" title="System Health" description="Is everything running? Checked live each time you open this page." />
      {!result.ok ? (
        <LoadError message={result.error} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Classes today" value={num('classes_today')} />
            <KpiCard label="Check-ins today" value={num('checkins_today')} />
            <KpiCard label="Signed in (7 days)" value={num('signed_in_last_7d')} hint={`${num('auth_users')} accounts total`} />
            <KpiCard label="Open support cases" value={num('open_support_cases')} href="/support" />
          </div>
          <SectionCard title="Checks">
            <ul className="divide-y divide-line">
              {checks.map((c) => (
                <li key={c.label} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <p className="font-medium text-ink">{c.label}</p>
                    <p className="text-xs text-mute">{c.detail}</p>
                  </div>
                  <StatusBadge status={c.ok ? 'healthy' : 'watch'} />
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-mute">Database clock: {formatDate(String(h.db_time ?? ''), true)} (Pacific)</p>
          </SectionCard>
          <div className="grid gap-4 sm:grid-cols-3">
            <KpiCard label="Members waiting approval" value={num('pending_members')} />
            <KpiCard label="Trials ending in 7 days" value={num('trials_ending_7d')} href="/subscriptions" />
            <KpiCard label="Unread notifications" value={num('unread_notifications')} href="/notifications" />
          </div>
        </>
      )}
    </div>
  );
}
