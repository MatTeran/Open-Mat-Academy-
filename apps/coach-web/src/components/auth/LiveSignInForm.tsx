'use client';

import { useState } from 'react';

import { liveSignIn, sendSignInLink } from '@/lib/auth/actions';

const MESSAGES: Record<string, string> = {
  missing: 'Please type your email address.',
  auth: 'That email and password didn’t match. Try again, or get a sign-in link by email instead.',
  link_failed: 'We couldn’t send the email just now. Please try again in a minute.',
  link_expired: 'That sign-in link has expired or was already used. Send yourself a new one below.',
};

export function LiveSignInForm({
  error,
  sent,
  email: initialEmail,
  mode: initialMode,
}: {
  error?: string;
  sent?: boolean;
  email?: string;
  mode?: string;
}) {
  const [mode, setMode] = useState<'link' | 'password'>(
    initialMode === 'password' || error === 'auth' ? 'password' : 'link',
  );
  const [email, setEmail] = useState(initialEmail ?? '');

  if (sent) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-gold/40 bg-gold/10 p-5">
          <p className="text-lg font-semibold text-white">Check your email</p>
          <p className="mt-2 text-base leading-7 text-mute">
            If <span className="text-white">{initialEmail}</span> belongs to a coach, we just sent a
            sign-in link. Open the email on this computer and click <strong className="text-white">Sign in</strong>.
          </p>
          <p className="mt-3 text-sm text-mute">Can’t find it? Check your spam or junk folder.</p>
        </div>
        <a href="/login" className="block text-center text-base text-gold-bright underline underline-offset-4">
          Use a different email
        </a>
      </div>
    );
  }

  const inputClass =
    'mt-2 w-full rounded-xl border border-line bg-elevated px-4 py-4 text-lg text-white placeholder:text-mute focus:border-gold focus:outline-none';
  const buttonClass =
    'w-full rounded-xl bg-gold px-5 py-4 text-lg font-semibold text-ink transition hover:bg-gold-bright focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-bright';

  return (
    <div className="space-y-5">
      {error && MESSAGES[error] ? (
        <p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 p-4 text-base text-red-200">
          {MESSAGES[error]}
        </p>
      ) : null}

      {mode === 'link' ? (
        <form action={sendSignInLink} className="space-y-5">
          <label className="block text-base font-medium text-white">
            Your email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="coach@yourgym.com"
              className={inputClass}
            />
          </label>
          <button type="submit" className={buttonClass}>
            Email me a sign-in link
          </button>
          <p className="text-sm leading-6 text-mute">
            No password needed. We’ll email you a link — click it and you’re in.
          </p>
        </form>
      ) : (
        <form action={liveSignIn} className="space-y-5">
          <label className="block text-base font-medium text-white">
            Your email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="coach@yourgym.com"
              className={inputClass}
            />
          </label>
          <label className="block text-base font-medium text-white">
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className={inputClass}
            />
          </label>
          <button type="submit" className={buttonClass}>
            Sign in
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={() => setMode(mode === 'link' ? 'password' : 'link')}
        className="w-full rounded-xl border border-line px-5 py-3 text-base text-white transition hover:bg-elevated"
      >
        {mode === 'link' ? 'I’d rather use my password' : 'Email me a sign-in link instead'}
      </button>
    </div>
  );
}
