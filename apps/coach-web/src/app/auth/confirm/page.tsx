import Image from 'next/image';
import { headers } from 'next/headers';
import Link from 'next/link';

import { PendingButton } from '@/components/auth/PendingButton';
import {
  APP_LINKS,
  cleanTokenHash,
  coachAppSignInLink,
  commandCenterLink,
  isPhone,
  linkTarget,
  linkType,
} from '@/lib/auth/confirmLink';
import { finishEmailLink } from '@/lib/auth/linkActions';

export const metadata = { title: 'One more tap · My Gi', robots: { index: false }, referrer: 'no-referrer' as const };

const buttonClass =
  'block w-full rounded-xl bg-gold px-5 py-4 text-center text-lg font-semibold text-ink transition hover:bg-gold-bright';

/** Every emailed link lands here. Nothing happens until the person taps the button. */
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const type = linkType(params.type);
  const tokenHash = params.error ? null : cleanTokenHash(params.token_hash);
  const { source, next } = linkTarget(params.to);
  const app = APP_LINKS[source];
  // Coaches on a phone choose: the app, or this website. Either one uses the link once.
  const offerCoachApp =
    type === 'email' &&
    (source === 'coach-app' ||
      (source === 'web' && next === '/command-center' && isPhone((await headers()).get('user-agent'))));

  const copy =
    type === 'recovery'
      ? { title: 'Choose a new password', body: 'Tap the button and we’ll help you set a new one.', button: 'Continue' }
      : offerCoachApp
        ? { title: 'You’re almost in', body: 'Where would you like to go?', button: 'Continue on the website' }
        : app
        ? { title: 'Confirm your email', body: 'One more tap and your My Gi account is ready.', button: 'Confirm my email' }
        : { title: 'You’re almost in', body: 'Tap the button to finish signing in.', button: 'Continue to My Gi' };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-card">
        <Image src="/sign-logo.png" alt="My Gi" width={80} height={80} className="rounded-2xl" priority />
        {tokenHash ? (
          <>
            <h1 className="mt-6 font-display text-3xl tracking-tight text-white">{copy.title}</h1>
            <p className="mt-3 text-lg leading-8 text-mute">{copy.body}</p>
            {source === 'command-center' ? (
              <a href={commandCenterLink(tokenHash, type)} className={`${buttonClass} mt-8`}>
                {copy.button}
              </a>
            ) : (
              <>
                {offerCoachApp ? (
                  <a href={coachAppSignInLink(tokenHash)} className={`${buttonClass} mt-8`}>
                    Open the Coach app
                  </a>
                ) : null}
                <form action={finishEmailLink} className={offerCoachApp ? 'mt-3' : 'mt-8'}>
                  <input type="hidden" name="token_hash" value={tokenHash} />
                  <input type="hidden" name="type" value={type} />
                  <input type="hidden" name="to" value={offerCoachApp ? '' : (params.to ?? '')} />
                  <PendingButton
                    pendingLabel="One moment…"
                    className={
                      offerCoachApp
                        ? 'block w-full rounded-xl border border-line px-5 py-4 text-center text-lg text-white hover:bg-elevated'
                        : buttonClass
                    }
                  >
                    {copy.button}
                  </PendingButton>
                </form>
                {offerCoachApp ? (
                  <p className="mt-6 text-sm leading-6 text-mute">Don’t have the app yet? Use the website for now.</p>
                ) : null}
              </>
            )}
          </>
        ) : (
          <>
            <h1 className="mt-6 font-display text-3xl tracking-tight text-white">That link has expired</h1>
            <p className="mt-3 text-lg leading-8 text-mute">
              Each link works once, for one hour.{' '}
              {app
                ? type === 'recovery'
                  ? 'Open the app and tap “Forgot password” to get a new one.'
                  : 'If you already tapped it once, your email is confirmed. Just open the app and sign in.'
                : 'Get a new one and open it right away.'}
            </p>
            {app ? (
              <a href={app.href} className={`${buttonClass} mt-8`}>
                {app.label}
              </a>
            ) : (
              <Link href={next === '/command-center' ? '/login' : next} className={`${buttonClass} mt-8`}>
                Get a new link
              </Link>
            )}
          </>
        )}
      </main>
    </div>
  );
}
