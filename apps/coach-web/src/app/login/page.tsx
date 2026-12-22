import Link from 'next/link';
import { redirect } from 'next/navigation';

import { BrandMark, SignInButton } from '@/components/auth/AuthActions';
import { LiveSignInForm } from '@/components/auth/LiveSignInForm';
import { demoSignOut } from '@/lib/auth/actions';
import { isDemoMode } from '@/lib/auth/permissions';
import { getCoachSession, getSignedInNonCoachEmail } from '@/lib/auth/session';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await getCoachSession();
  if (session) {
    redirect('/command-center');
  }
  const params = await searchParams;
  const nonCoachEmail = await getSignedInNonCoachEmail();

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-6 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(212,175,55,0.12),_transparent_55%)]" />
      <div className="relative w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-card">
        <BrandMark />
        <h1 className="mt-6 font-display text-3xl tracking-tight text-white">Coach sign in</h1>
        <p className="mt-3 text-base leading-7 text-mute">
          For gym owners and coaches. Members use the My Gi app on their phone.
        </p>

        <div className="mt-8">
          {isDemoMode() ? (
            <div className="space-y-4">
              <SignInButton />
              <p className="text-xs text-mute">Demo mode: sample gym data, no real accounts.</p>
            </div>
          ) : nonCoachEmail ? (
            <div className="space-y-4">
              <p className="rounded-xl border border-line bg-elevated p-4 text-base leading-7 text-mute">
                You’re signed in as <span className="text-white">{nonCoachEmail}</span>, but this account
                isn’t set up as a coach at any gym yet. Ask your gym owner to invite you as a coach.
              </p>
              <form action={demoSignOut}>
                <button
                  type="submit"
                  className="w-full rounded-xl border border-line px-5 py-3 text-base text-white hover:bg-elevated"
                >
                  Sign in with a different email
                </button>
              </form>
            </div>
          ) : (
            <LiveSignInForm
              error={params.error}
              sent={params.sent === '1'}
              email={params.email}
              mode={params.mode}
            />
          )}
        </div>
        <p className="mt-8 border-t border-line pt-6 text-center text-base text-mute">
          New to My Gi?{' '}
          <Link href="/start" className="text-white underline underline-offset-4">
            Add your gym
          </Link>
        </p>
      </div>
    </div>
  );
}
