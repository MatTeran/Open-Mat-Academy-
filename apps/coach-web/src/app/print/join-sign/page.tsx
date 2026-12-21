import Image from 'next/image';
import Link from 'next/link';

import { PrintButton } from '@/components/gym-access/PrintButton';
import { requireCoachSession } from '@/lib/auth/session';
import { formatCode } from '@/lib/gym-access/links';
import { getGymAccess } from '@/lib/gym-access/service';

export const metadata = { title: 'Front desk sign · My Gi' };

/** Printable letter-size sign: how to join this gym in the My Gi app. */
export default async function JoinSignPage() {
  const session = await requireCoachSession();
  const gym = await getGymAccess(session);

  return (
    <div className="min-h-screen bg-white text-black">
      <div className="mx-auto flex max-w-[8.5in] items-center justify-between gap-4 px-8 pt-6 print:hidden">
        <Link href="/members/add" className="text-lg underline underline-offset-4">
          ← Back
        </Link>
        <PrintButton />
      </div>

      <main className="mx-auto flex min-h-[10.5in] max-w-[8.5in] flex-col items-center justify-center px-10 py-10 text-center">
        <Image src="/sign-logo.png" alt="My Gi" width={160} height={160} priority />
        <h1 className="mt-6 text-5xl font-bold leading-tight">
          Join {session.academyName}
          <br />
          on the My Gi app
        </h1>

        <ol className="mt-12 w-full space-y-8 text-left text-3xl leading-snug">
          <li className="flex gap-5">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-black text-2xl font-bold text-white">1</span>
            <span>Download <strong>My Gi</strong> on your phone</span>
          </li>
          <li className="flex gap-5">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-black text-2xl font-bold text-white">2</span>
            <span>Create your account, then tap <strong>“I have a code”</strong></span>
          </li>
          <li className="flex gap-5">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-black text-2xl font-bold text-white">3</span>
            <span>Type our gym code:</span>
          </li>
        </ol>

        <p className="mt-8 rounded-3xl border-[6px] border-black px-10 py-6 font-mono text-8xl font-bold tracking-[0.15em]">
          {formatCode(gym.joinCode)}
        </p>

        <p className="mt-10 text-2xl">Questions? Ask any coach. See you on the mat!</p>
      </main>
    </div>
  );
}
