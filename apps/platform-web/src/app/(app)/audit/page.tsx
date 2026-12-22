import { LoadError } from '@/components/ops/Notice';
import { EmptyState, PageHeader } from '@/components/ui/Primitives';
import { requirePlatformSession } from '@/lib/auth/session';
import { formatDate, listPlatformAdmins, readTable } from '@/lib/services/ops';

type Row = {
  id: string;
  created_at: string;
  actor_user_id: string | null;
  actor_platform_role: string | null;
  academy_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata: Record<string, unknown>;
};

export default async function AuditPage() {
  await requirePlatformSession();
  const [result, admins] = await Promise.all([
    readTable<Row>('platform_audit_logs', { order: 'created_at', limit: 300 }),
    listPlatformAdmins(),
  ]);
  const who = (id: string | null) =>
    !id ? 'System' : (admins.ok ? admins.data.find((a) => a.id === id)?.email : null) ?? id.slice(0, 8);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Audit Logs"
        description="Every change made in the Command Center: who did it, when, and to what. Entries can't be edited or deleted."
      />
      {!result.ok ? (
        <LoadError message={result.error} />
      ) : result.data.length === 0 ? (
        <EmptyState title="Nothing logged yet" description="Changes you make here (plans, admins, support…) show up in this list." />
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-panel shadow-soft">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-line bg-ivory text-[11px] uppercase tracking-[0.12em] text-mute">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Who</th>
                <th className="px-4 py-3">What</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {result.data.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3">{formatDate(r.created_at, true)}</td>
                  <td className="px-4 py-3">{who(r.actor_user_id)}<p className="text-xs text-mute">{r.actor_platform_role}</p></td>
                  <td className="px-4 py-3 font-mono text-xs">{r.action}</td>
                  <td className="px-4 py-3 text-xs text-mute">{[r.target_type, r.target_id, r.academy_id].filter(Boolean).join(' · ')}</td>
                  <td className="max-w-xs px-4 py-3 font-mono text-[11px] text-mute">
                    {r.metadata && Object.keys(r.metadata).length ? JSON.stringify(r.metadata) : ''}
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
