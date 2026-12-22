'use client';

import Link from 'next/link';

import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/Primitives';
import type {
  AcademyStats,
  DirectoryCoach,
  DirectoryUser,
} from '@/lib/services/ops';

const BELT_COLORS: Record<string, string> = {
  white: 'bg-white border-line text-ink',
  blue: 'bg-blue-600 border-blue-700 text-white',
  purple: 'bg-purple-700 border-purple-800 text-white',
  brown: 'bg-amber-900 border-amber-950 text-white',
  black: 'bg-black border-black text-white',
};

export function BeltChip({ belt, stripes }: { belt: string | null; stripes: number | null }) {
  if (!belt) return <span className="text-mute">—</span>;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${
        BELT_COLORS[belt] ?? 'bg-ivory-2 text-ink'
      }`}
    >
      {belt}
      {stripes ? <span aria-label={`${stripes} stripes`}>{'▮'.repeat(stripes)}</span> : null}
    </span>
  );
}

function SampleTag() {
  return (
    <span className="ml-2 rounded bg-warning/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-warning">
      sample
    </span>
  );
}

function fmt(value: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function UsersTable({ rows }: { rows: DirectoryUser[] }) {
  return (
    <DataTable
      rows={rows}
      searchKeys={[
        (r) => r.fullName,
        (r) => r.email,
        (r) => r.memberships.map((m) => m.academy_name).join(' '),
      ]}
      emptyTitle="No people yet"
      emptyDescription="People appear here as soon as they create a My Gi account."
      columns={[
        {
          key: 'name',
          header: 'Person',
          sortValue: (r) => r.fullName.toLowerCase(),
          render: (r) => (
            <div>
              <p className="font-medium text-ink">
                {r.fullName}
                {r.isSample ? <SampleTag /> : null}
              </p>
              <p className="text-xs text-mute">{r.email}</p>
            </div>
          ),
        },
        {
          key: 'gyms',
          header: 'Gyms',
          render: (r) =>
            r.memberships.length === 0 ? (
              <span className="text-mute">Not in a gym yet</span>
            ) : (
              <div className="space-y-1">
                {r.memberships.map((m) => (
                  <div key={m.academy_id} className="flex flex-wrap items-center gap-2">
                    <Link href={`/academies/${m.academy_id}`} className="text-ink hover:underline">
                      {m.academy_name}
                    </Link>
                    <span className="text-xs capitalize text-mute">{m.role}</span>
                    {m.status !== 'active' ? <StatusBadge status={m.status} /> : null}
                    <BeltChip belt={m.belt} stripes={m.stripes} />
                  </div>
                ))}
              </div>
            ),
        },
        {
          key: 'platform',
          header: 'Command Center',
          render: (r) => (r.platformRole ? <StatusBadge status={r.platformRole} /> : <span className="text-mute">—</span>),
        },
        { key: 'joined', header: 'Joined', sortValue: (r) => r.createdAt, render: (r) => fmt(r.createdAt) },
        {
          key: 'seen',
          header: 'Last sign-in',
          sortValue: (r) => r.lastSignInAt ?? '',
          render: (r) => (r.isSample ? <span className="text-mute">can’t sign in</span> : fmt(r.lastSignInAt)),
        },
      ]}
    />
  );
}

export function CoachesTable({ rows }: { rows: DirectoryCoach[] }) {
  return (
    <DataTable
      rows={rows}
      searchKeys={[(r) => r.fullName, (r) => r.email, (r) => r.academyName, (r) => r.role]}
      emptyTitle="No coaches yet"
      emptyDescription="Coaches show up when a gym owner invites them in Coach Web."
      columns={[
        {
          key: 'name',
          header: 'Coach',
          sortValue: (r) => r.fullName.toLowerCase(),
          render: (r) => (
            <div>
              <p className="font-medium text-ink">
                {r.fullName}
                {r.isSample ? <SampleTag /> : null}
              </p>
              <p className="text-xs text-mute">{r.email}</p>
            </div>
          ),
        },
        {
          key: 'gym',
          header: 'Gym',
          sortValue: (r) => r.academyName,
          render: (r) => (
            <Link href={`/academies/${r.academyId}`} className="text-ink hover:underline">
              {r.academyName}
            </Link>
          ),
        },
        { key: 'role', header: 'Role', sortValue: (r) => r.role, render: (r) => <span className="capitalize">{r.role}</span> },
        { key: 'belt', header: 'Belt', render: (r) => <BeltChip belt={r.belt} stripes={r.stripes} /> },
        { key: 'last', header: 'Classes taught (30 days)', sortValue: (r) => r.classesLast30, render: (r) => r.classesLast30 },
        { key: 'next', header: 'Scheduled (next 30)', sortValue: (r) => r.classesNext30, render: (r) => r.classesNext30 },
        { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
      ]}
    />
  );
}

export function HealthTable({
  rows,
}: {
  rows: Array<AcademyStats & { score: number; label: string }>;
}) {
  return (
    <DataTable
      rows={rows}
      searchKeys={[(r) => r.name]}
      emptyTitle="No gyms yet"
      emptyDescription="Onboard a gym to see its health."
      columns={[
        {
          key: 'name',
          header: 'Gym',
          sortValue: (r) => r.name,
          render: (r) => (
            <Link href={`/academies/${r.id}`} className="font-medium text-ink hover:underline">
              {r.name}
            </Link>
          ),
        },
        { key: 'score', header: 'Health', sortValue: (r) => r.score, render: (r) => (
          <span className="flex items-center gap-2"><span className="font-display text-lg">{r.score}</span><StatusBadge status={r.label} /></span>
        ) },
        { key: 'members', header: 'Members', sortValue: (r) => r.members, render: (r) => r.members },
        { key: 'active', header: 'Trained (30d)', sortValue: (r) => r.activeMembers30, render: (r) =>
          r.members ? `${r.activeMembers30} (${Math.round((r.activeMembers30 / r.members) * 100)}%)` : '—' },
        { key: 'checkins', header: 'Check-ins (30d)', sortValue: (r) => r.checkinsLast30, render: (r) => {
          const delta = r.checkinsPrev30 ? Math.round(((r.checkinsLast30 - r.checkinsPrev30) / r.checkinsPrev30) * 100) : null;
          return (
            <span>
              {r.checkinsLast30}
              {delta != null ? (
                <span className={`ml-2 text-xs ${delta >= 0 ? 'text-success' : 'text-danger'}`}>
                  {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}%
                </span>
              ) : null}
            </span>
          );
        } },
        { key: 'upcoming', header: 'Classes ahead', sortValue: (r) => r.classesNext30, render: (r) => r.classesNext30 },
        { key: 'pending', header: 'Waiting approval', sortValue: (r) => r.pending, render: (r) => r.pending || '—' },
        { key: 'last', header: 'Last check-in', sortValue: (r) => r.lastCheckinAt ?? '', render: (r) => fmt(r.lastCheckinAt) },
      ]}
    />
  );
}
