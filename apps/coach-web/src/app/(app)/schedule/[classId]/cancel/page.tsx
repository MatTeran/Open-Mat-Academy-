import Link from 'next/link';
import { notFound } from 'next/navigation';

import { formatDay } from '@openmat/shared/data';

import { DataUnavailable } from '@/components/feedback/DataUnavailable';
import { cancelClassAction } from '@/lib/actions/schedule';
import { getCoachWebData } from '@/lib/data';
import { safeLoad } from '@/lib/data/safe-load';

export default async function CancelClassPage({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  const loaded = await safeLoad('cancel class', async () => {
    const data = await getCoachWebData();
    return data.classes.getById(classId);
  });
  if (!loaded.ok) {
    return <DataUnavailable title="Cancel class" retryHref={`/schedule/${classId}/cancel`} />;
  }
  const item = loaded.value;
  if (!item) {
    notFound();
  }
  const booked = item.reservedCount;
  const choice = 'w-full rounded-2xl border border-line bg-surface p-5 text-left shadow-card';

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="font-display text-3xl text-white">
        {item.seriesId ? 'Cancel which classes?' : 'Cancel this class?'}
      </h1>
      <p className="text-mute">{item.title}</p>
      <form action={cancelClassAction} className="space-y-3">
        <input type="hidden" name="classId" value={classId} />
        <button type="submit" name="scope" value="one" className={choice}>
          <span className="block font-medium text-white">Just {formatDay(item.date)}</span>
          <span className="text-sm text-mute">
            {booked
              ? `${booked} ${booked === 1 ? 'student' : 'students'} booked. It will say Cancelled in their app.`
              : 'Nobody has booked this one yet.'}
          </span>
        </button>
        {item.seriesId ? (
          <button type="submit" name="scope" value="all" className={choice}>
            <span className="block font-medium text-white">
              Every class from {formatDay(item.date).split(', ')[1]} on
            </span>
            <span className="text-sm text-mute">Takes it off your schedule. Past attendance is kept.</span>
          </button>
        ) : null}
      </form>
      <Link
        href={`/schedule/${classId}`}
        className="block rounded-xl border border-line px-4 py-3 text-center text-sm text-white"
      >
        Keep the class
      </Link>
    </div>
  );
}
