import Image from 'next/image';
import { redirect } from 'next/navigation';

import { PendingButton } from '@/components/auth/PendingButton';
import { saveNewPassword } from '@/lib/auth/linkActions';
import { resetSource } from '@/lib/auth/resetCookie';

export const metadata = { title: 'New password · My Gi', robots: { index: false } };

const ERRORS: Record<string, string> = {
  short: 'Use at least 8 characters.',
  match: 'Those two passwords don’t match. Type them again.',
  same: 'That’s your current password. Choose a different one.',
  weak: 'That password is too easy to guess. Try a longer one.',
  save: 'We couldn’t save it just now. Please try again.',
};
const inputClass =
  'mt-2 w-full rounded-xl border border-line bg-elevated px-4 py-4 text-lg text-white focus:border-gold focus:outline-none';

export default async function NewPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (!(await resetSource())) redirect('/auth/confirm?error=expired&type=recovery');
  const params = await searchParams;
  const error = params.error ? (ERRORS[params.error] ?? ERRORS.save) : null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-card">
        <Image src="/sign-logo.png" alt="My Gi" width={80} height={80} className="rounded-2xl" priority />
        <h1 className="mt-6 font-display text-3xl tracking-tight text-white">Choose a new password</h1>
        {error ? (
          <p role="alert" className="mt-6 rounded-xl border border-red-400/40 bg-red-500/10 p-4 text-base text-red-200">
            {error}
          </p>
        ) : null}
        <form action={saveNewPassword} className="mt-6 space-y-5">
          <label className="block text-base font-medium text-white">
            New password <span className="font-normal text-mute">(at least 8 characters)</span>
            <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
          </label>
          <label className="block text-base font-medium text-white">
            Type it again
            <input name="again" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
          </label>
          <PendingButton
            pendingLabel="Saving…"
            className="block w-full rounded-xl bg-gold px-5 py-4 text-center text-lg font-semibold text-ink transition hover:bg-gold-bright"
          >
            Save my new password
          </PendingButton>
        </form>
      </main>
    </div>
  );
}
