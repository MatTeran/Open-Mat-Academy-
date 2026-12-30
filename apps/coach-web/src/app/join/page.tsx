import Image from 'next/image';

import { formatCode } from '@/lib/gym-access/links';

export const metadata = { title: 'Join your gym · My Gi' };

/**
 * Public page behind invite links and shared gym-code links.
 * Opens the My Gi app with the invite or code filled in.
 */
export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const invite = params.invite?.replace(/[^a-zA-Z0-9]/g, '') ?? '';
  const code = params.code?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) ?? '';
  const appLink = invite
    ? `openmat://join?invite=${invite}`
    : code
      ? `openmat://join?code=${code}`
      : 'openmat://';
  const downloadUrl = process.env.NEXT_PUBLIC_MEMBER_APP_DOWNLOAD_URL || 'https://testflight.apple.com/join/XmVDa42Y';

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
        <Image src="/sign-logo.png" alt="My Gi" width={96} height={96} className="mx-auto rounded-2xl" priority />
        <h1 className="mt-6 font-display text-3xl tracking-tight text-white">
          {invite ? 'You’re invited!' : 'Join your gym on My Gi'}
        </h1>
        <p className="mt-3 text-lg leading-8 text-mute">
          {invite
            ? 'Your gym invited you to My Gi. Open the app to join — it only takes a minute.'
            : 'Open the My Gi app to join your gym.'}
        </p>

        <a
          href={appLink}
          className="mt-8 block w-full rounded-xl bg-gold px-5 py-4 text-lg font-semibold text-ink hover:bg-gold-bright"
        >
          Open My Gi
        </a>

        <div className="mt-8 rounded-xl border border-line bg-elevated p-5 text-left text-base leading-7 text-mute">
          <p className="font-semibold text-white">Don’t have the app yet?</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>
              {downloadUrl ? (
                <a href={downloadUrl} className="text-gold-bright underline underline-offset-4">
                  Download My Gi
                </a>
              ) : (
                'Download My Gi (ask your coach for the link)'
              )}
            </li>
            <li>Create your account</li>
            <li>Come back to this page and tap <strong className="text-white">Open My Gi</strong></li>
          </ol>
          {code ? (
            <p className="mt-4">
              Or tap <strong className="text-white">I have a code</strong> in the app and type{' '}
              <span className="font-mono text-xl font-bold tracking-widest text-gold-bright">{formatCode(code)}</span>
            </p>
          ) : null}
        </div>
      </main>
    </div>
  );
}
