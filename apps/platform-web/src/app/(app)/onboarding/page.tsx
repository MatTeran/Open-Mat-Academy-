import Link from 'next/link';

import {
  EmptyState,
  PageHeader,
  StatusBadge,
} from '@/components/ui/Primitives';
import { buttonClass, ghostButtonClass, Notice, type SearchParams } from '@/components/ops/Notice';
import { reviewGymListingAction } from '@/lib/actions/ops';
import { requirePlatformSession } from '@/lib/auth/session';
import { isDemoMode } from '@/lib/auth/permissions';
import { listAcademiesSummary } from '@/lib/services/overview';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function OnboardingPipelinePage({ searchParams }: { searchParams: SearchParams }) {
  await requirePlatformSession();
  const { ok, error } = await searchParams;
  const academies = await listAcademiesSummary();

  let rows: Array<{
    academyId: string;
    name: string;
    status: string;
    percent: number;
    nextAction: string | null;
  }> = academies.map((a) => ({
    academyId: a.id,
    name: a.name,
    status: 'configuring',
    percent: 20,
    nextAction: 'Complete onboarding milestones',
  }));

  let toReview: { id: string; name: string; place: string; phone: string | null }[] = [];

  if (!isDemoMode()) {
    try {
      const client = await createSupabaseServerClient();
      const { data: pending } = await client
        .from('academies')
        .select('id, name, created_at')
        .eq('listing_review', 'pending')
        .order('created_at');
      if (pending && pending.length > 0) {
        const { data: places } = await client
          .from('locations')
          .select('academy_id, address_line_1, city, state, phone')
          .in('academy_id', pending.map((gym) => gym.id));
        toReview = pending.map((gym) => {
          const at = places?.find((row) => row.academy_id === gym.id);
          return {
            id: String(gym.id),
            name: String(gym.name),
            place: [at?.address_line_1, at?.city, at?.state].filter(Boolean).join(', ') || 'No address given',
            phone: (at?.phone as string | null) ?? null,
          };
        });
      }
      const { data } = await client
        .from('academy_onboarding')
        .select('academy_id, status, percent_complete, recommended_next_action');
      if (data) {
        const byId = new Map(data.map((row) => [String(row.academy_id), row]));
        rows = academies.map((academy) => {
          const onboarding = byId.get(academy.id);
          return {
            academyId: academy.id,
            name: academy.name,
            status: onboarding ? String(onboarding.status) : 'lead',
            percent: onboarding ? Number(onboarding.percent_complete ?? 0) : 0,
            nextAction: onboarding
              ? (onboarding.recommended_next_action as string | null)
              : 'Start onboarding',
          };
        });
      }
    } catch {
      // table may not exist until migration applied
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Academies"
        title="Onboarding pipeline"
        description="Track where each academy is in launch readiness."
        actions={
          <Link
            href="/onboarding/new"
            className="rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-panel"
          >
            Onboard academy
          </Link>
        }
      />
      <Notice ok={ok} error={error} />
      {toReview.length > 0 ? (
        <section className="mb-8 rounded-card border border-line bg-panel p-5">
          <h2 className="text-lg font-semibold text-ink">New gyms to check ({toReview.length})</h2>
          <p className="mt-1 text-sm text-mute">
            These gyms signed themselves up and already work. Approve one to show it in the app’s gym search. Check
            that it’s a real gym and that the person runs it.
          </p>
          <ul className="mt-4 divide-y divide-line">
            {toReview.map((gym) => (
              <li key={gym.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <Link href={`/academies/${gym.id}`} className="font-semibold text-ink hover:underline">
                    {gym.name}
                  </Link>
                  <p className="text-sm text-mute">
                    {gym.place}
                    {gym.phone ? ` · ${gym.phone}` : ''}
                  </p>
                </div>
                <form action={reviewGymListingAction} className="flex gap-2">
                  <input type="hidden" name="academyId" value={gym.id} />
                  <button name="decision" value="approve" className={buttonClass}>
                    Approve
                  </button>
                  <button name="decision" value="decline" className={ghostButtonClass}>
                    Keep hidden
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title="No academies in pipeline"
          description="Provision an academy to begin tracking milestones."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <Link
              key={row.academyId}
              href={`/academies/${row.academyId}`}
              className="block rounded-card border border-line bg-panel p-5 shadow-soft hover:border-bronze/30"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-display text-xl text-ink">{row.name}</p>
                  <p className="mt-1 text-sm text-mute">
                    {row.nextAction ?? 'No next action'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={row.status} />
                  <span className="text-sm font-semibold text-ink">{row.percent}%</span>
                </div>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-ivory-2">
                <div
                  className="h-full rounded-full bg-bronze"
                  style={{ width: `${Math.min(100, Math.max(0, row.percent))}%` }}
                />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
