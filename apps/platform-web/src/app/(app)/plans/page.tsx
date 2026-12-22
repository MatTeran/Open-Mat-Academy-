import { LoadError, Notice, buttonClass, inputClass, type SearchParams } from '@/components/ops/Notice';
import { PageHeader, SectionCard, StatusBadge } from '@/components/ui/Primitives';
import { updatePlanAction } from '@/lib/actions/ops';
import { requirePlatformSession } from '@/lib/auth/session';
import { money, readTable } from '@/lib/services/ops';

type Plan = {
  id: string;
  name: string;
  description: string | null;
  billing_interval: string;
  rank: number;
  is_active: boolean;
  monthly_price_cents: number | null;
};
type Sub = { plan_id: string; status: string };
type Feature = { id: string; name: string };
type Default = { plan_id: string; feature_id: string; enabled: boolean };

export default async function PlansPage({ searchParams }: { searchParams?: SearchParams }) {
  const session = await requirePlatformSession();
  const params = (await searchParams) ?? {};
  const [plans, subs, features, defaults] = await Promise.all([
    readTable<Plan>('platform_plans', { order: 'rank', ascending: true }),
    readTable<Sub>('academy_subscriptions', { select: 'plan_id,status' }),
    readTable<Feature>('platform_features', { select: 'id,name', order: 'name', ascending: true }),
    readTable<Default>('plan_feature_defaults'),
  ]);

  const gymsOn = (planId: string) =>
    subs.ok ? subs.data.filter((s) => s.plan_id === planId && s.status !== 'cancelled').length : 0;
  const enabled = (planId: string, featureId: string) =>
    defaults.ok && defaults.data.some((d) => d.plan_id === planId && d.feature_id === featureId && d.enabled);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Business"
        title="Plans"
        description="What gyms can sign up for, and what each plan costs per month. Prices here are what Stripe will charge once billing is connected."
      />
      <Notice ok={params.ok} error={params.error} />
      {!plans.ok ? (
        <LoadError message={plans.error} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.data.map((p) => (
            <SectionCard key={p.id} title={p.name} action={<StatusBadge status={p.is_active ? 'active' : 'archived'} />}>
              <p className="text-sm text-mute">{p.description}</p>
              <p className="mt-4 font-display text-3xl text-ink">
                {p.monthly_price_cents == null ? <span className="text-mute">No price set</span> : `${money(p.monthly_price_cents)}/mo`}
              </p>
              <p className="mt-1 text-xs text-mute">{gymsOn(p.id)} gym(s) on this plan</p>
              {features.ok && features.data.length ? (
                <ul className="mt-4 grid grid-cols-1 gap-1 text-sm">
                  {features.data.map((f) => (
                    <li key={f.id} className={enabled(p.id, f.id) ? 'text-ink' : 'text-mute line-through'}>
                      {enabled(p.id, f.id) ? '✓' : '–'} {f.name}
                    </li>
                  ))}
                </ul>
              ) : null}
              {session.canMutateTenants ? (
                <form action={updatePlanAction} className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4">
                  <input type="hidden" name="id" value={p.id} />
                  <label className="flex flex-col gap-1 text-sm">
                    Monthly price ($)
                    <input
                      name="price"
                      inputMode="decimal"
                      defaultValue={p.monthly_price_cents == null ? '' : (p.monthly_price_cents / 100).toString()}
                      placeholder="99"
                      className={`${inputClass} w-28`}
                    />
                  </label>
                  <label className="flex items-center gap-2 pb-2 text-sm">
                    <input type="checkbox" name="isActive" defaultChecked={p.is_active} /> Offered
                  </label>
                  <button className={buttonClass}>Save</button>
                </form>
              ) : null}
            </SectionCard>
          ))}
        </div>
      )}
    </div>
  );
}
