import Image from 'next/image';
import Link from 'next/link';

export const metadata = { title: 'You’re on the team · My Gi', robots: { index: false } };

const buttonClass =
  'block w-full rounded-xl bg-gold px-5 py-4 text-center text-lg font-semibold text-ink transition hover:bg-gold-bright';
const otherClass =
  'mt-3 block w-full rounded-xl border border-line px-5 py-4 text-center text-lg text-white hover:bg-elevated';

/** Right after a coach accepts an invite. */
export default function WelcomePage() {
  const downloadUrl = process.env.NEXT_PUBLIC_COACH_APP_DOWNLOAD_URL;
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-card">
        <Image src="/sign-logo.png" alt="My Gi" width={80} height={80} className="rounded-2xl" priority />
        <h1 className="mt-6 font-display text-3xl tracking-tight text-white">You’re on the team</h1>
        <p className="mt-3 text-lg leading-8 text-mute">
          Use the My Gi Coach app on your phone to see your classes and check students in. Sign in with the same email.
          You won’t need a password.
        </p>
        {downloadUrl ? (
          <>
            <a href={downloadUrl} className={`${buttonClass} mt-8`}>
              Get the Coach app
            </a>
            <a href="openmat-coach://" className={otherClass}>
              I already have it
            </a>
          </>
        ) : (
          <>
            <a href="openmat-coach://" className={`${buttonClass} mt-8`}>
              Open the Coach app
            </a>
            <p className="mt-4 text-sm leading-6 text-mute">Don’t have it yet? Ask your gym for the download link.</p>
          </>
        )}
        <Link href="/command-center" className={otherClass}>
          Go to my dashboard here
        </Link>
      </main>
    </div>
  );
}
