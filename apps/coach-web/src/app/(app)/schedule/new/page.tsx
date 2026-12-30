import { ClassForm } from '@/components/schedule/ClassForm';
import { createClassAction } from '@/lib/actions/schedule';
import { requireCoachSession } from '@/lib/auth/session';

export default async function NewClassPage() {
  const session = await requireCoachSession();

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="font-display text-3xl text-white">New class</h1>
      <ClassForm action={createClassAction} coachName={session.user.fullName ?? ''} />
    </div>
  );
}
