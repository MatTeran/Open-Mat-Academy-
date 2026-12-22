import Link from 'next/link';

import { LoadError } from '@/components/ops/Notice';
import { PageHeader, SectionCard, StatusBadge } from '@/components/ui/Primitives';
import { requirePlatformSession } from '@/lib/auth/session';
import { academyStats } from '@/lib/services/ops';

const STAGES: { key: string; label: string }[] = [
  { key: 'lead', label: 'Lead' },
  { key: 'invited', label: 'Invited' },
  { key: 'account_created', label: 'Account created' },
  { key: 'branding_incomplete', label: 'Branding' },
  { key: 'configuring', label: 'Configuring' },
  { key: 'staff_invited', label: 'Coaches invited' },
  { key: 'schedule_ready', label: 'Schedule ready' },
  { key: 'students_invited', label: 'Members invited' },
  { key: 'activated', label: 'Activated' },
  { key: 'live', label: 'Live' },
];

export default async function OnboardingFunnelPage() {
  await requirePlatformSession();
  const stats = await academyStats();
  if (!stats.ok) return <LoadError message={stats.error} />;
  const gyms = stats.data;
  const index = (s: string | null) => STAGES.findIndex((x) => x.key === s);
  const reached = STAGES.map((stage, i) => ({
    ...stage,
    count: gyms.filter((g) => index(g.onboardingStatus) >= i).length,
    here: gyms.filter((g) => g.onboardingStatus === stage.key),
  }));
  const top = Math.max(1, gyms.length);
  const stalled = gyms.filter((g) => g.onboardingStatus === 'stalled');

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Data" title="Onboarding Funnel" description="How far each new gym has got with setup, and where they get stuck." />
      <SectionCard title={`${gyms.length} gym(s)`}>
        <ol className="space-y-2">
          {reached.map((s) => (
            <li key={s.key} className="grid grid-cols-[140px_1fr_auto] items-center gap-3 text-sm">
              <span className="text-ink">{s.label}</span>
              <span className="h-6 rounded bg-ivory">
                <span className="block h-6 rounded bg-bronze/70" style={{ width: `${(s.count / top) * 100}%` }} />
              </span>
              <span className="w-28 text-right text-mute">
                {s.count} reached{s.here.length ? ` · ${s.here.length} here` : ''}
              </span>
            </li>
          ))}
        </ol>
      </SectionCard>
      <SectionCard title="Where each gym is">
        <ul className="divide-y divide-line">
          {gyms.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <Link href={`/academies/${g.id}`} className="font-medium text-ink hover:underline">{g.name}</Link>
              <span className="flex items-center gap-3 text-mute">
                {g.onboardingPercent != null ? `${g.onboardingPercent}%` : ''}
                <StatusBadge status={g.onboardingStatus ?? 'not started'} />
              </span>
            </li>
          ))}
        </ul>
        {stalled.length ? <p className="mt-3 text-sm text-danger">{stalled.length} gym(s) stalled — reach out to them.</p> : null}
      </SectionCard>
    </div>
  );
}
