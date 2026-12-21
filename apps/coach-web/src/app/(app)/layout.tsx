import { AppSidebar } from '@/components/layout/AppSidebar';
import { requireCoachSession } from '@/lib/auth/session';
import { getGymAccess } from '@/lib/gym-access/service';

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireCoachSession();
  const pendingCount = await getGymAccess(session)
    .then((gym) => gym.pending.length)
    .catch(() => 0);

  return (
    <div className="flex min-h-screen bg-ink">
      <AppSidebar
        academyName={session.academyName}
        coachName={session.user.fullName ?? 'Coach'}
        pendingCount={pendingCount}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="flex-1 px-4 pb-10 pt-16 lg:px-8 lg:pt-8">
          {children}
        </main>
      </div>
    </div>
  );
}
