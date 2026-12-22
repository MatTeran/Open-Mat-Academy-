import { LoadError, Notice, buttonClass, inputClass, type SearchParams } from '@/components/ops/Notice';
import { PageHeader, SectionCard, StatusBadge } from '@/components/ui/Primitives';
import { setFeatureOverrideAction, setFeatureStateAction } from '@/lib/actions/ops';
import { requirePlatformSession } from '@/lib/auth/session';
import { readTable } from '@/lib/services/ops';

type Feature = { id: string; name: string; description: string | null; global_state: string };
type Override = { academy_id: string; feature_id: string; enabled: boolean };
type Academy = { id: string; name: string };

const STATE_HELP: Record<string, string> = {
  off: 'Hidden for everyone (unless a gym has an override).',
  beta: 'On for gyms you switch on below — use for trying things out.',
  ga: 'On for every gym whose plan includes it.',
};

export default async function FeaturesPage({ searchParams }: { searchParams?: SearchParams }) {
  const session = await requirePlatformSession();
  const params = (await searchParams) ?? {};
  const [features, overrides, academies] = await Promise.all([
    readTable<Feature>('platform_features', { order: 'name', ascending: true }),
    readTable<Override>('academy_feature_overrides'),
    readTable<Academy>('academies', { select: 'id,name', order: 'name', ascending: true }),
  ]);
  const gymName = (id: string) => (academies.ok ? academies.data.find((a) => a.id === id)?.name ?? id : id);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Platform" title="Features" description="Turn features on for everyone, or just for specific gyms." />
      <Notice ok={params.ok} error={params.error} />
      {!features.ok ? (
        <LoadError message={features.error} />
      ) : (
        <SectionCard title="All features">
          <ul className="divide-y divide-line">
            {features.data.map((f) => {
              const gymOverrides = overrides.ok ? overrides.data.filter((o) => o.feature_id === f.id) : [];
              return (
                <li key={f.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
                  <div className="max-w-xl">
                    <p className="font-medium text-ink">{f.name} <StatusBadge status={f.global_state === 'ga' ? 'live' : f.global_state} /></p>
                    {f.description ? <p className="mt-1 text-sm text-mute">{f.description}</p> : null}
                    {gymOverrides.length ? (
                      <p className="mt-1 text-xs text-mute">
                        Overrides: {gymOverrides.map((o) => `${gymName(o.academy_id)} ${o.enabled ? 'on' : 'off'}`).join(', ')}
                      </p>
                    ) : null}
                  </div>
                  {session.canMutateTenants ? (
                    <form action={setFeatureStateAction} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={f.id} />
                      <select name="state" defaultValue={f.global_state} className={inputClass}>
                        <option value="off">Off</option>
                        <option value="beta">Beta (chosen gyms)</option>
                        <option value="ga">On for everyone</option>
                      </select>
                      <button className={buttonClass}>Save</button>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <ul className="mt-4 space-y-1 text-xs text-mute">
            {Object.entries(STATE_HELP).map(([k, v]) => (<li key={k}><span className="font-semibold uppercase">{k}</span>: {v}</li>))}
          </ul>
        </SectionCard>
      )}
      {session.canMutateTenants && features.ok ? (
        <SectionCard title="Turn a feature on or off for one gym">
          <form action={setFeatureOverrideAction} className="flex flex-wrap items-end gap-3">
            <select name="featureId" required defaultValue="" className={inputClass}>
              <option value="" disabled>Feature</option>
              {features.data.map((f) => (<option key={f.id} value={f.id}>{f.name}</option>))}
            </select>
            <select name="academyId" required defaultValue="" className={inputClass}>
              <option value="" disabled>Gym</option>
              {(academies.ok ? academies.data : []).map((a) => (<option key={a.id} value={a.id}>{a.name}</option>))}
            </select>
            <select name="mode" defaultValue="on" className={inputClass}>
              <option value="on">On</option>
              <option value="off">Off</option>
              <option value="default">Back to default</option>
            </select>
            <button className={buttonClass}>Save</button>
          </form>
        </SectionCard>
      ) : null}
    </div>
  );
}
