import { GymLookForm } from '@/components/settings/GymLookForm';
import { requireCoachSession } from '@/lib/auth/session';
import { getGymLook } from '@/lib/gym-look-server';

export const metadata = { title: 'Make it yours · My Gi' };

/** Right after a gym is created: its own logo and banner, before anything else. */
export default async function StartLookPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await requireCoachSession();
  const params = await searchParams;
  const code = params.code?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) ?? '';
  const next = code ? `/start?done=${code}` : '/command-center';

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
        <h1 className="font-display text-3xl tracking-tight text-white">Make it yours</h1>
        <p className="mb-6 mt-3 text-lg leading-8 text-mute">This is what your students will see.</p>
        <GymLookForm look={await getGymLook(session)} doneHref={next} skipHref={next} />
      </main>
    </div>
  );
}
