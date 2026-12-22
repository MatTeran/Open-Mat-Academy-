import Link from 'next/link';

import { DataUnavailable } from '@/components/feedback/DataUnavailable';
import { checkInAction } from '@/lib/actions/schedule';
import { getCoachWebData } from '@/lib/data';
import { safeLoad } from '@/lib/data/safe-load';

const CHECK_IN_ERRORS: Record<string, string> = {
  failed: 'That check-in did not save. Please try again.',
  name: 'Type the visitor’s name first.',
};

export default async function CheckInPage({
  searchParams,
}: {
  searchParams: Promise<{ classId?: string; q?: string; error?: string }>;
}) {
  const params = await searchParams;
  const loaded = await safeLoad('check-in', async () => {
    const data = await getCoachWebData();
    const classes = (await data.classes.list({ date: data.today })).filter(
      (item) => item.status !== 'cancelled',
    );
    const classId = classes.some((item) => item.id === params.classId)
      ? params.classId
      : classes[0]?.id;
    const selected = classId ? await data.classes.getById(classId) : null;
    const roster = selected ? await data.attendance.listByClass(selected.id) : [];
    const members = await data.members.list(params.q);
    return { classes, classId, selected, roster, members };
  });

  const frontDesk = (
    <header>
      <p className="text-xs uppercase tracking-[0.2em] text-gold">Operations</p>
      <h1 className="font-display text-3xl text-white">Check-In</h1>
      <p className="text-sm text-mute">
        Check members in by hand, or open the QR screen for the front door.
      </p>
      <Link
        href="/front-desk"
        className="mt-4 inline-block rounded-xl bg-gold px-4 py-3 text-base font-semibold text-ink hover:bg-gold-bright"
      >
        Open front-desk QR screen
      </Link>
      <p className="mt-2 text-sm text-mute">
        Put it on a tablet or TV by the door. Members scan with their phone camera to check in.
      </p>
    </header>
  );

  if (!loaded.ok) {
    return (
      <div className="space-y-6">
        {frontDesk}
        <DataUnavailable title="Today’s classes" retryHref="/check-in" />
      </div>
    );
  }

  const { classes, classId, selected, roster, members } = loaded.value;
  const checkedInIds = new Set(
    roster
      .filter((item) => ['present', 'late', 'walk_in', 'visitor'].includes(item.status))
      .map((item) => item.memberId)
      .filter(Boolean),
  );
  const errorMessage = params.error ? CHECK_IN_ERRORS[params.error] ?? CHECK_IN_ERRORS.failed : null;

  return (
    <div className="space-y-6">
      {frontDesk}

      {errorMessage ? (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {errorMessage}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {classes.map((item) => (
          <Link
            key={item.id}
            href={`/check-in?classId=${item.id}`}
            className={`rounded-xl px-3 py-2 text-sm ${
              item.id === classId
                ? 'bg-gold/15 text-gold-bright'
                : 'border border-line text-mute'
            }`}
          >
            {item.startTime.slice(0, 5)} · {item.title}
          </Link>
        ))}
      </div>

      {selected ? (
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
            <h2 className="mb-3 font-display text-lg text-white">
              Manual check-in · {selected.title}
            </h2>
            <form className="mb-4" action="/check-in" method="get">
              <input type="hidden" name="classId" value={selected.id} />
              <input
                name="q"
                defaultValue={params.q ?? ''}
                placeholder="Search members"
                className="w-full rounded-xl border border-line bg-elevated px-3 py-2 text-sm text-white"
              />
            </form>
            <ul className="space-y-2">
              {members.length === 0 ? (
                <li className="text-sm text-mute">
                  {params.q ? 'No members match that search.' : 'No members yet.'}
                </li>
              ) : null}
              {members.map((member) => (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-elevated px-3 py-2"
                >
                  <div>
                    <p className="text-sm text-white">{member.fullName}</p>
                    <p className="text-xs capitalize text-mute">
                      {member.belt} · {member.stripes} stripes
                    </p>
                  </div>
                  {checkedInIds.has(member.id) ? (
                    <span className="text-xs text-emerald-300">Checked in ✓</span>
                  ) : (
                    <div className="flex gap-3">
                      <form action={checkInAction}>
                        <input type="hidden" name="classId" value={selected.id} />
                        <input type="hidden" name="memberId" value={member.id} />
                        <input type="hidden" name="memberName" value={member.fullName} />
                        <input type="hidden" name="memberEmail" value={member.email} />
                        <input type="hidden" name="status" value="present" />
                        <button type="submit" className="rounded-lg bg-gold px-3 py-1.5 text-sm font-semibold text-ink">
                          Check in
                        </button>
                      </form>
                      <form action={checkInAction}>
                        <input type="hidden" name="classId" value={selected.id} />
                        <input type="hidden" name="memberId" value={member.id} />
                        <input type="hidden" name="memberName" value={member.fullName} />
                        <input type="hidden" name="memberEmail" value={member.email} />
                        <input type="hidden" name="status" value="late" />
                        <button type="submit" className="px-2 py-1.5 text-sm text-gold">
                          Late
                        </button>
                      </form>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <form action={checkInAction} className="mt-4 space-y-2 border-t border-line pt-4">
              <input type="hidden" name="classId" value={selected.id} />
              <input type="hidden" name="status" value="walk_in" />
              <input
                name="memberName"
                required
                placeholder="Walk-in / visitor name"
                className="w-full rounded-xl border border-line bg-elevated px-3 py-2 text-sm text-white"
              />
              <label className="flex items-center gap-2 text-xs text-mute">
                <input type="checkbox" name="isFirstVisit" /> First visit / visitor
              </label>
              <button
                type="submit"
                className="rounded-xl border border-gold/40 px-3 py-2 text-sm text-gold-bright"
              >
                Add walk-in
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
            <h2 className="mb-3 font-display text-lg text-white">Current roster</h2>
            <ul className="space-y-2 text-sm">
              {roster.length === 0 ? (
                <li className="text-mute">Nobody is on the roster yet.</li>
              ) : null}
              {roster.map((item) => (
                <li key={item.id} className="flex justify-between text-mute">
                  <span>{item.memberName}</span>
                  <span className="capitalize">{item.status.replace('_', ' ')}</span>
                </li>
              ))}
            </ul>
            <Link
              href={`/schedule/${selected.id}`}
              className="mt-4 inline-block text-sm text-gold"
            >
              Open full roster
            </Link>
          </section>
        </div>
      ) : (
        <p className="text-sm text-mute">No classes scheduled today.</p>
      )}
    </div>
  );
}
