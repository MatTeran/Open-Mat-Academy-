import { FrontDesk } from '@/components/front-desk/FrontDesk';
import { requireCoachSession } from '@/lib/auth/session';

export const metadata = { title: 'Front desk check-in · My Gi' };

/** Full-screen QR check-in for a tablet, laptop or TV at the front desk. */
export default async function FrontDeskPage() {
  const session = await requireCoachSession();
  return <FrontDesk academyName={session.academyName} />;
}
