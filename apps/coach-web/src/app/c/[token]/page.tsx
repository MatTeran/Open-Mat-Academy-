import Image from 'next/image';

import { OpenAppRedirect } from '@/components/front-desk/OpenAppRedirect';
import { isCheckInToken } from '@/lib/front-desk';

export const metadata = { title: 'Check in · My Gi' };

/**
 * Where a phone camera lands after scanning the front-desk QR code.
 * Hands the code to the My Gi app, which does the check-in.
 */
export default async function CheckInLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = isCheckInToken(token);
  const appLink = valid ? `openmat://checkin?t=${token}` : 'openmat://';
  const downloadUrl = process.env.NEXT_PUBLIC_MEMBER_APP_DOWNLOAD_URL;

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      {valid ? <OpenAppRedirect href={appLink} /> : null}
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
        <Image src="/sign-logo.png" alt="My Gi" width={96} height={96} className="mx-auto rounded-2xl" priority />
        <h1 className="mt-6 font-display text-3xl tracking-tight text-white">
          {valid ? 'Checking you in…' : 'That code didn’t work'}
        </h1>
        <p className="mt-3 text-lg leading-8 text-mute">
          {valid
            ? 'Tap Open My Gi to finish. The code only works for a minute, so scan the screen again if it has expired.'
            : 'Scan the code on the front-desk screen again.'}
        </p>
        <a
          href={appLink}
          className="mt-8 block w-full rounded-xl bg-gold px-5 py-4 text-lg font-semibold text-ink hover:bg-gold-bright"
        >
          Open My Gi
        </a>
        <div className="mt-8 rounded-xl border border-line bg-elevated p-5 text-left text-base leading-7 text-mute">
          <p className="font-semibold text-white">New here?</p>
          <p className="mt-1">
            {downloadUrl ? (
              <a href={downloadUrl} className="text-gold-bright underline underline-offset-4">
                Download My Gi
              </a>
            ) : (
              'Download My Gi'
            )}
            , create your account, then scan the screen again to join the gym.
          </p>
        </div>
      </main>
    </div>
  );
}
