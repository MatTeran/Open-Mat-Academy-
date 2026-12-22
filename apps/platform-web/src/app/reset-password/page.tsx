import { redirect } from 'next/navigation';

import { BrandMark } from '@/components/auth/AuthActions';
import { setNewPassword } from '@/lib/auth/passwordActions';
import { isDemoMode } from '@/lib/auth/permissions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const ERRORS: Record<string, string> = {
  short: 'Use at least 8 characters.',
  mismatch: 'The two passwords don’t match.',
  failed: 'That didn’t work. Try a different password, or request a new link.',
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>;
}) {
  if (isDemoMode()) redirect('/login');
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?error=link_expired');

  const params = (await searchParams) ?? {};
  const message = params.error ? ERRORS[params.error] ?? ERRORS.failed : null;

  return (
    <div className="flex min-h-screen items-center px-6">
      <section className="mx-auto w-full max-w-md rounded-card border border-line bg-panel p-8 shadow-soft">
        <BrandMark />
        <h1 className="mt-6 font-display text-2xl text-ink">Choose a new password</h1>
        <p className="mt-3 text-sm text-mute">For {user.email}</p>
        <form action={setNewPassword} className="mt-6 space-y-3">
          <input
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="New password (8+ characters)"
            className="w-full rounded-lg border border-line bg-ivory px-3 py-2 text-sm"
          />
          <input
            name="confirm"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            placeholder="Type it again"
            className="w-full rounded-lg border border-line bg-ivory px-3 py-2 text-sm"
          />
          {message ? <p className="text-sm text-danger">{message}</p> : null}
          <button
            type="submit"
            className="w-full rounded-lg bg-ink px-4 py-3 text-sm font-semibold text-panel transition hover:bg-ink-soft"
          >
            Save password and sign in
          </button>
        </form>
      </section>
    </div>
  );
}
