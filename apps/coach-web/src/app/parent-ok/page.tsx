import Image from 'next/image';
import type { ReactNode } from 'react';

import { PendingButton } from '@/components/auth/PendingButton';
import { isDemoMode } from '@/lib/auth/permissions';
import { cleanToken } from '@/lib/parentToken';
import { createSupabaseServerClient } from '@/lib/supabase/server';

import { sayYes } from './actions';

export const metadata = { title: 'Your teen on My Gi', robots: { index: false }, referrer: 'no-referrer' as const };

const CONTACT = 'valley.mat1@gmail.com';
const ERRORS: Record<string, string> = {
  guardian: 'Tick the box to say you’re their parent or guardian.',
  save: 'That didn’t save. Please try again.',
};

async function linkWorks(token: string | null): Promise<boolean> {
  if (!token) return false;
  if (isDemoMode()) return true;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc('answer_parent_permission', { p_token: token, p_approve: false });
  return data === true;
}

function Mail() {
  return (
    <a href={`mailto:${CONTACT}`} className="text-white underline underline-offset-4">
      {CONTACT}
    </a>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-6 py-10">
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-lg leading-8 text-mute shadow-card">
        <Image src="/sign-logo.png" alt="My Gi" width={80} height={80} className="rounded-2xl" priority />
        <h1 className="mt-6 font-display text-3xl leading-tight tracking-tight text-white">{title}</h1>
        {children}
      </main>
    </div>
  );
}

export default async function ParentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  if (params.done) {
    return (
      <Card title="Thank you">
        <p className="mt-3">Your teen can finish making their account now. Their phone moves on by itself.</p>
        <p className="mt-4">
          Changed your mind, or want their account deleted? Email <Mail />.
        </p>
      </Card>
    );
  }

  const token = cleanToken(params.token);
  if (!token || !(await linkWorks(token))) {
    return (
      <Card title="This link isn’t active">
        <p className="mt-3">Links last 7 days. Ask your teen to open My Gi and tap Send it again.</p>
      </Card>
    );
  }

  const error = params.error ? (ERRORS[params.error] ?? ERRORS.save) : null;
  return (
    <Card title="Is it OK for your teen to use My Gi?">
      <p className="mt-3">My Gi is the app their Brazilian Jiu Jitsu gym uses.</p>
      <dl className="mt-6 space-y-4">
        <div>
          <dt className="font-semibold text-white">What they can do</dt>
          <dd>See the class schedule, save a spot, check in and follow their belts.</dd>
        </div>
        <div>
          <dt className="font-semibold text-white">What we keep</dt>
          <dd>Their name, email, classes, training log and belts, and your email. Never their birthday.</dd>
        </div>
        <div>
          <dt className="font-semibold text-white">Who sees it</dt>
          <dd>
            Their gym’s coaches. Students at their gym can find their name, photo and belt, and they can turn that off in
            Settings. We don’t sell it or show ads.
          </dd>
        </div>
      </dl>
      <p className="mt-6">
        <a href="https://my-gi.app/privacy" className="text-white underline underline-offset-4">
          Read the privacy policy
        </a>
      </p>
      <form action={sayYes} className="mt-6">
        <input type="hidden" name="token" value={token} />
        <label className="flex items-start gap-3 text-white">
          <input type="checkbox" name="guardian" required className="mt-1.5 h-6 w-6 shrink-0 accent-white" />
          <span>I’m their parent or legal guardian.</span>
        </label>
        {error ? (
          <p role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 p-4 text-base text-red-200">
            {error}
          </p>
        ) : null}
        <PendingButton
          pendingLabel="One moment…"
          className="mt-6 block w-full rounded-xl bg-gold px-5 py-4 text-center text-lg font-semibold text-ink transition hover:bg-gold-bright"
        >
          Yes, they can use My Gi
        </PendingButton>
      </form>
      <p className="mt-6 text-base leading-7">Don’t want them to? Just close this page. No account will be made.</p>
    </Card>
  );
}
