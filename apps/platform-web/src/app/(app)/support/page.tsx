import Link from 'next/link';

import { LoadError, Notice, buttonClass, inputClass, type SearchParams } from '@/components/ops/Notice';
import { EmptyState, KpiCard, PageHeader, SectionCard, StatusBadge } from '@/components/ui/Primitives';
import { addSupportNoteAction, createSupportCaseAction } from '@/lib/actions/ops';
import { requirePlatformSession } from '@/lib/auth/session';
import { formatDate, readTable } from '@/lib/services/ops';

type Case = {
  id: string;
  academy_id: string;
  status: string;
  priority: string;
  subject: string;
  created_at: string;
  updated_at: string;
  academies: { name: string } | null;
};
type NoteRow = { id: string; case_id: string | null; body: string; created_at: string; author_user_id: string | null };
type Academy = { id: string; name: string };

const PRIORITY_ORDER: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export default async function SupportPage({ searchParams }: { searchParams?: SearchParams }) {
  const session = await requirePlatformSession();
  const params = (await searchParams) ?? {};
  const [cases, notes, academies] = await Promise.all([
    readTable<Case>('academy_support_cases', { select: '*, academies(name)', order: 'updated_at' }),
    readTable<NoteRow>('academy_support_notes', { order: 'created_at', ascending: true }),
    readTable<Academy>('academies', { select: 'id,name', order: 'name', ascending: true }),
  ]);
  const rows = (cases.ok ? cases.data : []).sort(
    (a, b) =>
      Number(['resolved', 'closed'].includes(a.status)) - Number(['resolved', 'closed'].includes(b.status)) ||
      (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9),
  );
  const selected = rows.find((c) => c.id === params.case);
  const selectedNotes = notes.ok && selected ? notes.data.filter((n) => n.case_id === selected.id) : [];
  const open = rows.filter((c) => c.status === 'open' || c.status === 'pending');

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Operations" title="Support" description="Help requests from gyms. Keep notes so anyone on the team can pick up a case." />
      <Notice ok={params.ok} error={params.error} />
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Open" value={open.length} />
        <KpiCard label="Urgent or high" value={open.filter((c) => c.priority === 'urgent' || c.priority === 'high').length} />
        <KpiCard label="Resolved" value={rows.length - open.length} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <SectionCard title="Cases">
          {!cases.ok ? (
            <LoadError message={cases.error} />
          ) : rows.length === 0 ? (
            <EmptyState title="No cases" description="When a gym needs help, open a case so nothing gets lost." />
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/support?case=${c.id}`}
                    className={`block rounded-lg px-2 py-3 hover:bg-ivory/70 ${selected?.id === c.id ? 'bg-ivory' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-medium text-ink">{c.subject}</p>
                      <StatusBadge status={c.status} />
                    </div>
                    <p className="mt-1 text-xs text-mute">
                      {c.academies?.name ?? c.academy_id} · {c.priority} priority · updated {formatDate(c.updated_at)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
        {selected ? (
          <SectionCard title={selected.subject} action={<Link href="/support" className="text-sm text-mute hover:text-ink">Close</Link>}>
            <p className="text-sm text-mute">
              <Link href={`/academies/${selected.academy_id}`} className="hover:underline">{selected.academies?.name}</Link>
              {' · '}opened {formatDate(selected.created_at, true)}
            </p>
            <ol className="mt-4 space-y-3">
              {selectedNotes.length === 0 ? <li className="text-sm text-mute">No notes yet.</li> : null}
              {selectedNotes.map((n) => (
                <li key={n.id} className="rounded-lg bg-ivory px-3 py-2 text-sm">
                  <p className="whitespace-pre-wrap text-ink">{n.body}</p>
                  <p className="mt-1 text-xs text-mute">{formatDate(n.created_at, true)}</p>
                </li>
              ))}
            </ol>
            {session.canMutateTenants ? (
              <form action={addSupportNoteAction} className="mt-4 space-y-3">
                <input type="hidden" name="caseId" value={selected.id} />
                <input type="hidden" name="academyId" value={selected.academy_id} />
                <textarea name="body" rows={3} placeholder="Add a note (what you did, what they said)…" className={`${inputClass} w-full`} />
                <div className="flex flex-wrap items-center gap-3">
                  <select name="status" defaultValue="" className={inputClass}>
                    <option value="">Keep status ({selected.status})</option>
                    <option value="open">Open</option>
                    <option value="pending">Waiting on gym</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                  <button className={buttonClass}>Save</button>
                </div>
              </form>
            ) : null}
          </SectionCard>
        ) : session.canMutateTenants ? (
          <SectionCard title="Open a new case">
            <form action={createSupportCaseAction} className="space-y-3">
              <select name="academyId" required defaultValue="" className={`${inputClass} w-full`}>
                <option value="" disabled>Which gym?</option>
                {(academies.ok ? academies.data : []).map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <input name="subject" required placeholder="What do they need help with?" className={`${inputClass} w-full`} />
              <textarea name="note" rows={3} placeholder="Details (optional)" className={`${inputClass} w-full`} />
              <div className="flex items-center gap-3">
                <select name="priority" defaultValue="medium" className={inputClass}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
                <button className={buttonClass}>Open case</button>
              </div>
            </form>
          </SectionCard>
        ) : (
          <EmptyState title="Pick a case" description="Select a case to read its notes." />
        )}
      </div>
    </div>
  );
}
