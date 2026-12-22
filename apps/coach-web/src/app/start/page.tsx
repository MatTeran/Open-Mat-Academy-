import Image from 'next/image';
import Link from 'next/link';

import { createGym, startGymSignup } from '@/lib/actions/gymSignup';
import { isDemoMode } from '@/lib/auth/permissions';
import { demoSignOut } from '@/lib/auth/actions';
import { formatCode } from '@/lib/gym-access/links';
import { cleanLine, US_TIMEZONES } from '@/lib/gym-signup';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata = {
  title: 'Add your gym · My Gi',
  description: 'Set up your Jiu Jitsu gym on My Gi. Free for 30 days, no card needed.',
};

const ERRORS: Record<string, string> = {
  missing: 'Please fill in your name and your gym’s name.',
  email: 'That email doesn’t look right. Check it and try again.',
  wait: 'We just sent you an email. Wait a minute, then try again.',
  send: 'We couldn’t send the email just now. Please try again in a few minutes.',
  link: 'That link expired or was opened in a different browser. Send yourself a new one.',
  create: 'We couldn’t set up your gym just now. Please try again in a minute.',
};

const inputClass =
  'mt-2 w-full rounded-xl border border-line bg-elevated px-4 py-4 text-lg text-white placeholder:text-mute focus:border-gold focus:outline-none';
const buttonClass =
  'block w-full rounded-xl bg-gold px-5 py-4 text-center text-lg font-semibold text-ink transition hover:bg-gold-bright';
const labelClass = 'block text-base font-medium text-white';

async function signedInEmail(): Promise<string | null> {
  if (isDemoMode()) return null;
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    return data.user?.email ?? null;
  } catch {
    return null;
  }
}

/** Public page where a gym owner adds their gym. Members can share it with the gym's name filled in. */
export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const gym = cleanLine(params.gym, 80);
  const done = params.done?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  const sent = cleanLine(params.sent, 200);
  const email = await signedInEmail();
  const error = params.error ? (ERRORS[params.error] ?? ERRORS.create) : cleanLine(params.message, 160);

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-card">
        <Image src="/sign-logo.png" alt="My Gi" width={80} height={80} className="rounded-2xl" priority />

        {done ? (
          <>
            <h1 className="mt-6 font-display text-3xl tracking-tight text-white">Your gym is ready</h1>
            <p className="mt-3 text-lg leading-8 text-mute">
              Students join in the My Gi app with this code. You approve each one.
            </p>
            <p className="mt-6 rounded-2xl border border-line bg-elevated p-5 text-center font-mono text-4xl font-bold tracking-widest text-white">
              {formatCode(done)}
            </p>
            <h2 className="mt-8 text-lg font-semibold text-white">Do these next</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-lg leading-8 text-mute">
              <li>Add your classes</li>
              <li>Invite your coaches and students</li>
              <li>Open the QR screen at your front desk</li>
            </ol>
            <Link href="/schedule" className={`${buttonClass} mt-8`}>
              Add my classes
            </Link>
            <Link
              href="/command-center"
              className="mt-3 block w-full rounded-xl border border-line px-5 py-4 text-center text-lg text-white hover:bg-elevated"
            >
              Go to my dashboard
            </Link>
            <p className="mt-6 text-sm leading-6 text-mute">
              Your 30-day free trial has started. We check new gyms before they show up in the app’s gym search.
              Your code works right away.
            </p>
          </>
        ) : sent ? (
          <>
            <h1 className="mt-6 font-display text-3xl tracking-tight text-white">Check your email</h1>
            <p className="mt-3 text-lg leading-8 text-mute">
              We sent a link to <span className="text-white">{sent}</span>. Open it <strong className="text-white">on this
              device, in this browser</strong>, to finish setting up {gym || 'your gym'}.
            </p>
            <p className="mt-4 text-sm text-mute">Can’t find it? Check your spam or junk folder.</p>
          </>
        ) : (
          <>
            <h1 className="mt-6 font-display text-3xl tracking-tight text-white">
              {email ? 'Tell us about your gym' : 'Add your gym to My Gi'}
            </h1>
            <p className="mt-3 text-lg leading-8 text-mute">
              {email
                ? 'You can change any of this later.'
                : 'Class sign-ups, check-in and progress tracking for your students. Free for 30 days, no card needed.'}
            </p>
            {error ? (
              <p role="alert" className="mt-6 rounded-xl border border-red-400/40 bg-red-500/10 p-4 text-base text-red-200">
                {error}
              </p>
            ) : null}

            {email ? (
              <form action={createGym} className="mt-6 space-y-5">
                <label className={labelClass}>
                  Gym name
                  <input name="gym" required minLength={2} maxLength={80} defaultValue={gym} className={inputClass} />
                </label>
                <label className={labelClass}>
                  Street address
                  <input name="address" maxLength={160} autoComplete="street-address" className={inputClass} />
                </label>
                <label className={labelClass}>
                  City
                  <input name="city" required maxLength={80} autoComplete="address-level2" className={inputClass} />
                </label>
                <div className="grid grid-cols-2 gap-4">
                  <label className={labelClass}>
                    State
                    <input name="state" required maxLength={40} autoComplete="address-level1" className={inputClass} />
                  </label>
                  <label className={labelClass}>
                    ZIP
                    <input name="zip" maxLength={20} autoComplete="postal-code" className={inputClass} />
                  </label>
                </div>
                <label className={labelClass}>
                  Gym phone
                  <input name="phone" type="tel" maxLength={30} autoComplete="tel" className={inputClass} />
                </label>
                <label className={labelClass}>
                  Time zone
                  <select name="timezone" defaultValue="America/Los_Angeles" className={inputClass}>
                    {US_TIMEZONES.map((zone) => (
                      <option key={zone.value} value={zone.value}>
                        {zone.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit" className={buttonClass}>
                  Create my gym
                </button>
              </form>
            ) : (
              <form action={startGymSignup} className="mt-6 space-y-5">
                <label className={labelClass}>
                  Gym name
                  <input name="gym" required minLength={2} maxLength={80} defaultValue={gym} className={inputClass} />
                </label>
                <label className={labelClass}>
                  Your name
                  <input name="name" required minLength={2} maxLength={80} autoComplete="name" className={inputClass} />
                </label>
                <label className={labelClass}>
                  Your email
                  <input name="email" type="email" required maxLength={200} autoComplete="email" className={inputClass} />
                </label>
                <button type="submit" className={buttonClass}>
                  Email me a link to start
                </button>
              </form>
            )}

            {email ? (
              <form action={demoSignOut} className="mt-6 text-center text-sm text-mute">
                Signed in as {email}.{' '}
                <button type="submit" className="underline underline-offset-4 hover:text-white">
                  Not you?
                </button>
              </form>
            ) : (
              <p className="mt-6 text-center text-base text-mute">
                Already set up?{' '}
                <Link href="/login" className="text-white underline underline-offset-4">
                  Coach sign in
                </Link>
              </p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
