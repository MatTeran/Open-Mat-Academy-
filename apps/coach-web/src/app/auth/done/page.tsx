import Image from 'next/image';
import Link from 'next/link';

import { APP_LINKS, type LinkSource } from '@/lib/auth/confirmLink';

export const metadata = { title: 'All set · My Gi', robots: { index: false } };

const buttonClass =
  'block w-full rounded-xl bg-gold px-5 py-4 text-center text-lg font-semibold text-ink transition hover:bg-gold-bright';

export default async function DonePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const app = APP_LINKS[params.from as LinkSource];
  const password = params.did === 'password';

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-card">
        <Image src="/sign-logo.png" alt="My Gi" width={80} height={80} className="rounded-2xl" priority />
        <h1 className="mt-6 font-display text-3xl tracking-tight text-white">
          {password ? 'Your new password is saved' : 'Your email is confirmed'}
        </h1>
        <p className="mt-3 text-lg leading-8 text-mute">
          {app
            ? password
              ? 'Open the app and sign in with your new password.'
              : 'Open the app and sign in to find your gym.'
            : 'You can sign in now, here or in the app.'}
        </p>
        {app ? (
          <a href={app.href} className={`${buttonClass} mt-8`}>
            {app.label}
          </a>
        ) : (
          <>
            <a href="openmat://" className={`${buttonClass} mt-8`}>
              Open My Gi
            </a>
            <Link
              href="/login"
              className="mt-3 block w-full rounded-xl border border-line px-5 py-4 text-center text-lg text-white hover:bg-elevated"
            >
              Coach sign in
            </Link>
          </>
        )}
        {app ? <p className="mt-6 text-sm leading-6 text-mute">On a computer? Pick up your phone and open the app there.</p> : null}
      </main>
    </div>
  );
}
