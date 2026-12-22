import { Notice, LoadError, buttonClass, ghostButtonClass, inputClass, type SearchParams } from '@/components/ops/Notice';
import { PageHeader, SectionCard, StatusBadge } from '@/components/ui/Primitives';
import { removePlatformAdminAction, setPlatformAdminAction } from '@/lib/actions/ops';
import { requirePlatformSession } from '@/lib/auth/session';
import { formatDate, listPlatformAdmins } from '@/lib/services/ops';

const ROLE_HELP: Record<string, string> = {
  superadmin: 'Everything, including adding or removing admins.',
  ops: 'Onboard gyms, change plans, run support. Can’t manage admins.',
  support: 'Read-only. Can look things up to help gyms.',
};

export default async function PlatformAdminsPage({ searchParams }: { searchParams?: SearchParams }) {
  const session = await requirePlatformSession();
  const params = (await searchParams) ?? {};
  const result = await listPlatformAdmins();
  const isSuper = session.platformRole === 'superadmin';

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="People" title="Platform Admins" description="Who can sign in to the Command Center, and what they can do." />
      <Notice ok={params.ok} error={params.error} />
      <SectionCard title="Admins">
        {!result.ok ? (
          <LoadError message={result.error} />
        ) : (
          <ul className="divide-y divide-line">
            {result.data.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-ink">
                    {a.fullName} {a.id === session.user.id ? <span className="text-xs text-mute">(you)</span> : null}
                  </p>
                  <p className="text-xs text-mute">
                    {a.email} · last sign-in {formatDate(a.lastSignInAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={a.role} />
                  {isSuper && a.id !== session.user.id ? (
                    <form action={removePlatformAdminAction}>
                      <input type="hidden" name="userId" value={a.id} />
                      <button className={ghostButtonClass}>Remove</button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <SectionCard title="Add or change an admin">
        {isSuper ? (
          <form action={setPlatformAdminAction} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Their email
              <input name="email" type="email" required className={`${inputClass} w-72`} placeholder="name@example.com" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Role
              <select name="role" className={inputClass} defaultValue="support">
                <option value="support">Support (read-only)</option>
                <option value="ops">Ops</option>
                <option value="superadmin">Superadmin</option>
              </select>
            </label>
            <button className={buttonClass}>Save</button>
          </form>
        ) : (
          <p className="text-sm text-mute">Only a superadmin can add or change admins.</p>
        )}
        <ul className="mt-5 space-y-1 text-sm text-mute">
          {Object.entries(ROLE_HELP).map(([role, help]) => (
            <li key={role}>
              <span className="font-semibold capitalize text-ink">{role}:</span> {help}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-mute">The person needs a My Gi account first.</p>
      </SectionCard>
    </div>
  );
}
