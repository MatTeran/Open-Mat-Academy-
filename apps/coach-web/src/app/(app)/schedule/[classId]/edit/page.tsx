import Link from 'next/link';
import { notFound } from 'next/navigation';

import { DataUnavailable } from '@/components/feedback/DataUnavailable';
import { ClassForm } from '@/components/schedule/ClassForm';
import { updateClassAction } from '@/lib/actions/schedule';
import { getCoachWebData } from '@/lib/data';
import { safeLoad } from '@/lib/data/safe-load';

export default async function EditClassPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = await params;
  const loaded = await safeLoad('edit class', async () => {
    const data = await getCoachWebData();
    return data.classes.getById(classId);
  });
  if (!loaded.ok) {
    return <DataUnavailable title="Change class" retryHref={`/schedule/${classId}/edit`} />;
  }
  const item = loaded.value;
  if (!item) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <header className="space-y-2">
        <Link href={`/schedule/${classId}`} className="text-sm text-mute underline">
          Back
        </Link>
        <h1 className="font-display text-3xl text-white">Change class</h1>
      </header>
      <ClassForm action={updateClassAction} coachName={item.instructorName} item={item} />
    </div>
  );
}
