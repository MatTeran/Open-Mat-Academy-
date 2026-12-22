import Link from 'next/link';

import { LoadError, Notice, buttonClass, inputClass, type SearchParams } from '@/components/ops/Notice';
import { KpiCard, PageHeader, StatusBadge } from '@/components/ui/Primitives';
import { updateSubscriptionAction } from '@/lib/actions/ops';
import { requirePlatformSession } from '@/lib/auth/session';
import { formatDate, money, readTable } from '@/lib/services/ops';

type Sub = {
  id: string;
  academy_id: string;
  plan_id: string;
  status: string;
  trial_ends_at: string | null;
  renews_at: string | null;
  mrr_cents: number | null;
  provider_customer_id: string | null;
  academies: { name: string } | null;
};
type Plan = { id: string; name: string; monthly_price_cents: number | null };
type Academy = { id: string; name: string };

export default async function SubscriptionsPage({ searchParams }: { searchParams?: SearchParams }) {
  const session = await requirePlatformSession();
  const params = (await searchParams) ?? {};
  const [subs, plans, academies] = await Promise.all([
    readTable<Sub>('academy_subscriptions', { select: '*, academies(name)', order: 'created_at' }),
    readTable<Plan>('platform_plans', { select: 'id,name,monthly_price_cents', order: 'rank', ascending: true }),
    readTable<Academy>('academies', { select: 'id,name', order: 'name', ascending: true }),
  ]);
  const rows = subs.ok ? subs.data : [];
  const withSub = new Set(rows.map((r) => r.academy_id));
  const missing = academies.ok ? academies.data.filter((a) => !withSub.has(a.id)) : [];
  const now = Date.now();
  const mrr = rows.filter((r) => r.status === 'active').reduce((t, r) => t + (r.mrr_cents ?? 0), 0);
  const trialMrr = rows.filter((r) => r.status === 'trial').reduce((t, r) => t + (r.mrr_cents ?? 0), 0);
  const ending = rows.filter(
    (r) => r.status === 'trial' && r.trial_ends_at && new Date(r.trial_ends_at).getTime() - now < 7 * 86400000,
  );
  const planName = (id: string) => (plans.ok ? plans.data.find((p) => p.id === id)?.name ?? id : id);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Business"
        title="Subscriptions"
        description="Which plan each gym is on, trials, and what they pay. Stripe will update these automatically once billing is connected; until then you can change them here."
      />
      <Notice ok={params.ok} error={params.error} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Paying MRR" value={money(mrr)} hint={`ARR ${money(mrr * 12)}`} />
        <KpiCard label="On trial" value={rows.filter((r) => r.status === 'trial').length} hint={`${money(trialMrr)}/mo if they all convert`} />
        <KpiCard label="Trials ending in 7 days" value={ending.length} />
        <KpiCard label="Past due" value={rows.filter((r) => r.status === 'past_due').length} />
      </div>
      {!subs.ok ? (
        <LoadError message={subs.error} />
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-panel shadow-soft">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-line bg-ivory text-[11px] uppercase tracking-[0.12em] text-mute">
              <tr>
                <th className="px-4 py-3">Gym</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Trial ends</th>
                <th className="px-4 py-3">Monthly</th>
                <th className="px-4 py-3">Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...rows, ...missing.map((a) => ({ id: `new-${a.id}`, academy_id: a.id, plan_id: '', status: 'none', trial_ends_at: null, renews_at: null, mrr_cents: null, provider_customer_id: null, academies: { name: a.name } }))].map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-3">
                    <Link href={`/academies/${r.academy_id}`} className="font-medium text-ink hover:underline">
                      {r.academies?.name ?? r.academy_id}
                    </Link>
                    {r.provider_customer_id ? <p className="text-xs text-mute">Stripe linked</p> : null}
                  </td>
                  <td className="px-4 py-3">{r.plan_id ? planName(r.plan_id) : <span className="text-mute">No plan</span>}</td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  <td className="px-4 py-3">{r.status === 'trial' ? formatDate(r.trial_ends_at) : '—'}</td>
                  <td className="px-4 py-3">{money(r.mrr_cents)}</td>
                  <td className="px-4 py-3">
                    {session.canMutateTenants && plans.ok ? (
                      <form action={updateSubscriptionAction} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="academyId" value={r.academy_id} />
                        <select name="planId" defaultValue={r.plan_id || 'trial'} className={inputClass}>
                          {plans.data.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                        <select name="status" defaultValue={r.status === 'none' ? 'trial' : r.status} className={inputClass}>
                          {['trial', 'active', 'past_due', 'suspended', 'cancelled'].map((s) => (
                            <option key={s} value={s}>{s.replace('_', ' ')}</option>
                          ))}
                        </select>
                        <select name="extendTrialDays" defaultValue="0" className={inputClass}>
                          <option value="0">Trial: keep</option>
                          <option value="7">+7 days</option>
                          <option value="14">+14 days</option>
                          <option value="30">+30 days</option>
                        </select>
                        <button className={buttonClass}>Save</button>
                      </form>
                    ) : (
                      <span className="text-mute">Read-only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
