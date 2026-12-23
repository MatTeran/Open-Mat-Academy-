import Image from 'next/image';

import { PendingButton } from '@/components/auth/PendingButton';
import { isDemoMode } from '@/lib/auth/permissions';
import { cleanLine } from '@/lib/gym-signup';
import { acceptCoachInvite, startCoachJoin, switchEmail } from '@/lib/staff/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata = { title: 'You’re invited to coach · My Gi', robots: { index: false }, referrer: 'no-referrer' as const };

const ERRORS: Record<string, string> = {
  name: 'Please type your name.',
  wait: 'We just sent you an email. Wait a minute, then try again.',
  send: 'We couldn’t send the email just now. Please try again in a few minutes.',
};
const buttonClass =
  'block w-full rounded-xl bg-gold px-5 py-4 text-center text-lg font-semibold text-ink transition hover:bg-gold-bright';

interface Invite {
  gym: string;
  inviter: string | null;
  email: string;
}

async function load(token: string): Promise<{ invite: Invite | null; signedIn: string | null }> {
  if (isDemoMode()) {
    return { invite: { gym: '209 Jiu Jitsu', inviter: 'Chris Smith', email: 'coach@example.com' }, signedIn: null };
  }
  const supabase = await createSupabaseServerClient();
  const [preview, user] = await Promise.all([
    supabase.rpc('preview_coach_invite', { p_token: token }),
    supabase.auth.getUser(),
  ]);
  return {
    invite: (preview.data as Invite[] | null)?.[0] ?? null,
    signedIn: user.data.user?.email?.toLowerCase() ?? null,
  };
}

export default async function CoachInvitePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const token = (params.token ?? '').replace(/[^a-f0-9]/g, '').slice(0, 64);
  const { invite, signedIn } = await load(token);
  const error = params.error ? (ERRORS[params.error] ?? ERRORS.send) : cleanLine(params.message, 160);
  const rightPerson = Boolean(invite && signedIn && signedIn === invite.email.toLowerCase());

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-card">
        <Image src="/sign-logo.png" alt="My Gi" width={80} height={80} className="rounded-2xl" priority />
        {!invite ? (
          <>
            <h1 className="mt-6 font-display text-3xl tracking-tight text-white">This invite isn’t active</h1>
            <p className="mt-3 text-lg leading-8 text-mute">
              It may have expired or already been used. If you’ve joined, just sign in. Otherwise, ask your gym to send a
              new one.
            </p>
            <a href="/login" className={`${buttonClass} mt-8`}>
              Sign in
            </a>
          </>
        ) : params.sent && !rightPerson ? (
          <>
            <h1 className="mt-6 font-display text-3xl tracking-tight text-white">Check your email</h1>
            <p className="mt-3 text-lg leading-8 text-mute">
              We sent a link to <span className="text-white">{invite.email}</span>. Open it on any device to finish joining{' '}
              {invite.gym}.
            </p>
            <p className="mt-4 text-sm text-mute">Can’t find it? Check your spam or junk folder.</p>
          </>
        ) : (
          <>
            <h1 className="mt-6 font-display text-3xl tracking-tight text-white">Coach at {invite.gym}</h1>
            <p className="mt-3 text-lg leading-8 text-mute">
              {invite.inviter ? `${invite.inviter} invited you.` : 'You’ve been invited.'} You’ll be able to see your
              classes, check students in and track their progress.
            </p>
            {error ? (
              <p role="alert" className="mt-6 rounded-xl border border-red-400/40 bg-red-500/10 p-4 text-base text-red-200">
                {error}
              </p>
            ) : null}
            {rightPerson ? (
              <form action={acceptCoachInvite} className="mt-8">
                <input type="hidden" name="token" value={token} />
                <PendingButton pendingLabel="One moment…" className={buttonClass}>
                  Join {invite.gym}
                </PendingButton>
              </form>
            ) : signedIn ? (
              <form action={switchEmail} className="mt-6">
                <p className="mb-5 text-lg leading-8 text-mute">
                  This invite is for <span className="text-white">{invite.email}</span>, but you’re signed in as{' '}
                  <span className="text-white">{signedIn}</span>.
                </p>
                <input type="hidden" name="token" value={token} />
                <PendingButton pendingLabel="One moment…" className={buttonClass}>
                  Switch to {invite.email}
                </PendingButton>
              </form>
            ) : (
              <form action={startCoachJoin} className="mt-6 space-y-5">
                <input type="hidden" name="token" value={token} />
                <label className="block text-base font-medium text-white">
                  Your name
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={80}
                    autoComplete="name"
                    className="mt-2 w-full rounded-xl border border-line bg-elevated px-4 py-4 text-lg text-white focus:border-gold focus:outline-none"
                  />
                </label>
                <PendingButton pendingLabel="One moment…" className={buttonClass}>
                  Join as a coach
                </PendingButton>
                <p className="text-sm leading-6 text-mute">
                  We’ll email {invite.email} a link to make sure it’s you. No password needed.
                </p>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
