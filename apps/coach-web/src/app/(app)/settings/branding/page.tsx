import { canManageAcademy } from '@openmat/shared/auth/membership';

import { GymLookForm } from '@/components/settings/GymLookForm';
import { requireCoachSession } from '@/lib/auth/session';
import { getGymLook } from '@/lib/gym-look-server';

export default async function GymLookPage() {
  const session = await requireCoachSession();
  return (
    <div className="max-w-xl">
      <h2 className="font-display text-2xl text-white">Your gym’s page</h2>
      <p className="mb-6 mt-2 text-lg leading-8 text-mute">Your logo, banner and welcome. New students see this first.</p>
      {canManageAcademy(session.memberships, session.academyId) ? (
        <GymLookForm look={await getGymLook(session)} />
      ) : (
        <p className="text-lg text-white">Only the owner or a manager can change this.</p>
      )}
    </div>
  );
}
