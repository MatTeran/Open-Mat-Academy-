import Link from 'next/link';

import { BrandMark } from '@/components/auth/AuthActions';
import { requestPasswordReset } from '@/lib/auth/passwordActions';

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams?: Promise<{ sent?: string; error?: string }>;
}) {
  const params = (await searchParams) ?? {};
  return (
    <div className="flex min-h-screen items-center px-6">
      <section className="mx-auto w-full max-w-md rounded-card border border-line bg-panel p-8 shadow-soft">
        <BrandMark />
        <h1 className="mt-6 font-display text-2xl text-ink">Reset your password</h1>
        {params.sent ? (
          <p className="mt-4 text-sm leading-6 text-ink">
            If that email has a My Gi account, a reset link is on its way. Open the email
            and click the link to choose a new password. It can take a minute to arrive —
            check spam too.
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm leading-6 text-mute">
              Enter your email and we&apos;ll send you a link to set a new password.
            </p>
            <form action={requestPasswordReset} className="mt-6 space-y-3">
              <input
                name="email"
                type="email"
                required
                autoComplete="username"
                placeholder="you@example.com"
                className="w-full rounded-lg border border-line bg-ivory px-3 py-2 text-sm"
              />
              {params.error ? (
                <p className="text-sm text-danger">Please enter your email.</p>
              ) : null}
              <button
                type="submit"
                className="w-full rounded-lg bg-ink px-4 py-3 text-sm font-semibold text-panel transition hover:bg-ink-soft"
              >
                Email me a reset link
              </button>
            </form>
          </>
        )}
        <p className="mt-6 text-sm">
          <Link href="/login" className="text-mute underline-offset-4 hover:text-ink hover:underline">
            Back to sign in
          </Link>
        </p>
      </section>
    </div>
  );
}
