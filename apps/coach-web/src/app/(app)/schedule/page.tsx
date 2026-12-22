import Link from 'next/link';
import { CLASS_LEVEL_LABELS } from '@openmat/shared/types';

import { WeekCalendar } from '@/components/schedule/WeekCalendar';
import { DataUnavailable } from '@/components/feedback/DataUnavailable';
import { getCoachWebData } from '@/lib/data';
import { addDaysISO } from '@/lib/data/live-mapping';
import { safeLoad } from '@/lib/data/safe-load';
import { formatGiType, startOfWeek, toISODate } from '@/lib/schedule/week';

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view = 'week' } = await searchParams;
  const loaded = await safeLoad('schedule', async () => {
    const data = await getCoachWebData();
    // Live gyms: a window around today instead of every class ever created.
    const range =
      data.mode === 'live'
        ? { from: addDaysISO(data.today, -56), to: addDaysISO(data.today, 112) }
        : undefined;
    return { classes: await data.classes.list(range), today: data.today };
  });
  if (!loaded.ok) {
    return <DataUnavailable title="Schedule" retryHref={`/schedule?view=${view}`} />;
  }
  const { classes, today } = loaded.value;
  const weekStart = toISODate(startOfWeek(new Date(`${today}T12:00:00`)));

  const dayClasses = classes.filter((item) => item.date === today);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-gold">Calendar</p>
          <h1 className="font-display text-3xl text-white">Schedule</h1>
          <p className="text-sm text-mute">
            Desktop week grid with timed class blocks — not the mobile schedule UI.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['day', 'week', 'list'] as const).map((item) => (
            <Link
              key={item}
              href={`/schedule?view=${item}`}
              className={`rounded-xl px-3 py-2 text-sm capitalize ${
                view === item
                  ? 'border-b-2 border-gold bg-transparent text-gold-bright'
                  : 'border border-line text-mute'
              }`}
            >
              {item}
            </Link>
          ))}
          <Link
            href="/schedule/new"
            className="rounded-xl bg-gold px-3 py-2 text-sm font-semibold text-ink"
          >
            Add class
          </Link>
        </div>
      </header>

      {view === 'week' ? (
        <WeekCalendar
          classes={classes}
          initialWeekStart={weekStart}
          todayISO={today}
        />
      ) : null}

      {view === 'day' ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="min-w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-mute">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Instructor</th>
                <th className="px-4 py-3">Capacity</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {dayClasses.map((item) => (
                <tr key={item.id} className="border-t border-line/80">
                  <td className="px-4 py-3 text-mute">
                    {item.startTime}–{item.endTime}
                  </td>
                  <td className="px-4 py-3 text-white">{item.title}</td>
                  <td className="px-4 py-3 text-mute">{item.instructorName}</td>
                  <td className="px-4 py-3 text-mute">
                    {item.reservedCount}/{item.capacity}
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/schedule/${item.id}`} className="text-xs text-gold">
                      Roster
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {view === 'list' ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="min-w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-mute">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Instructor</th>
                <th className="px-4 py-3">Gi</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-4 py-3">Capacity</th>
                <th className="px-4 py-3">Waitlist</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {classes.map((item) => (
                <tr key={item.id} className="border-t border-line/80">
                  <td className="px-4 py-3 text-mute">{item.date}</td>
                  <td className="px-4 py-3 text-mute">
                    {item.startTime}–{item.endTime}
                  </td>
                  <td className="px-4 py-3 text-white">{item.title}</td>
                  <td className="px-4 py-3 text-mute">{item.instructorName}</td>
                  <td className="px-4 py-3 text-mute">
                    {formatGiType(item.giType)}
                  </td>
                  <td className="px-4 py-3 text-mute">
                    {CLASS_LEVEL_LABELS[item.level] ?? item.level}
                  </td>
                  <td className="px-4 py-3 text-mute">
                    {item.reservedCount}/{item.capacity}
                  </td>
                  <td className="px-4 py-3 text-mute">{item.waitlistCount}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/schedule/${item.id}`} className="text-xs text-gold">
                        Roster
                      </Link>
                      <Link
                        href={`/check-in?classId=${item.id}`}
                        className="text-xs text-gold"
                      >
                        Check-In
                      </Link>
                      <Link
                        href={`/schedule/${item.id}/edit`}
                        className="text-xs text-gold"
                      >
                        Edit
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
