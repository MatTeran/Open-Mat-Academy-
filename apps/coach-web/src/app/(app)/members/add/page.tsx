import Link from 'next/link';

import { CopyButton } from '@/components/gym-access/CopyButton';
import { requireCoachSession } from '@/lib/auth/session';
import {
  approveMemberAction,
  createInviteAction,
  declineMemberAction,
  newCodeAction,
  setApprovalAction,
} from '@/lib/gym-access/actions';
import { codeLink, formatCode, inviteLink, mailtoHref, smsHref } from '@/lib/gym-access/links';
import { siteOrigin } from '@/lib/gym-access/origin';
import { getGymAccess } from '@/lib/gym-access/service';

const DONE: Record<string, (name?: string) => string> = {
  approved: (name) => `✓ ${name ?? 'They'} can now use the app.`,
  declined: (name) => `${name ?? 'That request'} was removed.`,
  approval_on: () => '✓ Saved. Your code lets adults straight in. You approve everyone else.',
  approval_off: () => '✓ Saved. Everyone can join right away.',
  new_code: () => '✓ New code made. The old code no longer works.',
};

function timeAgo(iso: string): string {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function Step({ n, title, children, id }: { n: number; title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="rounded-2xl border border-line bg-surface p-5 sm:p-6 lg:p-8">
      <div className="flex items-center gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold text-lg font-bold text-ink">
          {n}
        </span>
        <h2 className="font-display text-2xl tracking-tight text-white">{title}</h2>
      </div>
      {/* Full width below the heading (no indent), so phones get the whole screen. */}
      <div className="mt-4 space-y-4 text-base leading-7 text-mute sm:pl-14">{children}</div>
    </section>
  );
}

export default async function AddMembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireCoachSession();
  const params = await searchParams;
  const [gym, origin] = await Promise.all([getGymAccess(session), siteOrigin()]);
  const gymName = session.academyName;
  const doneMessage = params.done ? DONE[params.done]?.(params.name) : null;
  const newInviteLink = params.invite ? inviteLink(origin, params.invite) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-sm uppercase tracking-[0.16em] text-gold">Members</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight text-white">Add members</h1>
        <p className="mt-3 text-lg leading-8 text-mute">
          Members join {gymName} from the My Gi app on their phone. The easiest way: give them your
          gym code.
        </p>
      </header>

      {doneMessage ? (
        <p role="status" className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-lg text-emerald-200">
          {doneMessage}
        </p>
      ) : null}

      {gym.pending.length > 0 ? (
        <section className="rounded-2xl border-2 border-gold bg-gold/10 p-6 lg:p-8" aria-labelledby="waiting">
          <h2 id="waiting" className="font-display text-2xl tracking-tight text-white">
            {gym.pending.length === 1
              ? '1 person is waiting to join'
              : `${gym.pending.length} people are waiting to join`}
          </h2>
          <p className="mt-2 text-base text-mute">
            Only let in people you recognize from your gym.
          </p>
          <ul className="mt-5 space-y-3">
            {gym.pending.map((person) => (
              <li
                key={person.membershipId}
                className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-lg font-semibold text-white">{person.name}</p>
                  {person.kids?.length ? <p className="text-base text-white">Kids: {person.kids.join(', ')}</p> : null}
                  <p className="text-sm text-mute">
                    {person.email && person.email !== person.name ? `${person.email} · ` : ''}
                    asked {timeAgo(person.requestedAt)}
                  </p>
                </div>
                <div className="flex gap-3">
                  <form action={approveMemberAction}>
                    <input type="hidden" name="membershipId" value={person.membershipId} />
                    <input type="hidden" name="name" value={person.name} />
                    <button
                      type="submit"
                      className="rounded-xl bg-gold px-6 py-3 text-base font-semibold text-ink hover:bg-gold-bright"
                    >
                      Let them in
                    </button>
                  </form>
                  <form action={declineMemberAction}>
                    <input type="hidden" name="membershipId" value={person.membershipId} />
                    <input type="hidden" name="name" value={person.name} />
                    <button
                      type="submit"
                      className="rounded-xl border border-line bg-elevated px-5 py-3 text-base font-semibold text-white hover:border-gold"
                    >
                      I don’t know them
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Step n={1} id="code" title="Share your gym code">
        <p>Tell members to download My Gi, tap <strong className="text-white">I have a code</strong>, and type this:</p>
        <div className="flex flex-col items-start gap-4 rounded-2xl border border-line bg-elevated p-6 sm:flex-row sm:items-center sm:justify-between">
          <p
            className="whitespace-nowrap font-mono text-4xl font-bold tracking-[0.15em] text-gold-bright sm:text-6xl"
            aria-label={`Gym code ${gym.joinCode.split('').join(' ')}`}
          >
            {formatCode(gym.joinCode)}
          </p>
          <CopyButton value={gym.joinCode} label="Copy code" />
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/print/join-sign"
            target="_blank"
            className="rounded-xl border border-line bg-elevated px-5 py-3 text-base font-semibold text-white hover:border-gold"
          >
            🖨 Print a sign for the front desk
          </Link>
          <CopyButton
            value={codeLink(origin, gym.joinCode)}
            label="Copy a link to share"
            className="!bg-transparent !text-white border border-line hover:!bg-elevated"
          />
        </div>
      </Step>

      <Step n={2} id="invite" title="Or invite one person">
        <p>
          Good for a new student, or someone who isn’t at the gym. They get a link that joins them
          straight in — no code to type, and no approval needed.
        </p>
        {newInviteLink ? (
          <div className="space-y-4 rounded-2xl border border-gold/50 bg-gold/10 p-5">
            <p className="text-lg font-semibold text-white">
              Your invite link is ready{params.email ? ` for ${params.email}` : ''}. Send it now:
            </p>
            <p className="break-all rounded-xl bg-ink p-3 font-mono text-sm text-white">{newInviteLink}</p>
            <div className="flex flex-wrap gap-3">
              <CopyButton value={newInviteLink} label="Copy link" />
              <a
                href={smsHref(gymName, newInviteLink)}
                className="rounded-xl border border-line bg-elevated px-5 py-3 text-base font-semibold text-white hover:border-gold"
              >
                💬 Send as a text
              </a>
              <a
                href={mailtoHref(params.email ?? null, gymName, newInviteLink)}
                className="rounded-xl border border-line bg-elevated px-5 py-3 text-base font-semibold text-white hover:border-gold"
              >
                ✉️ Send as an email
              </a>
            </div>
            <p className="text-sm">Each link works once and expires in 30 days.</p>
          </div>
        ) : null}
        <form action={createInviteAction} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block flex-1 text-base font-medium text-white">
            Their email <span className="font-normal text-mute">(optional)</span>
            <input
              name="email"
              type="email"
              placeholder="name@email.com"
              className="mt-2 w-full rounded-xl border border-line bg-elevated px-4 py-3 text-lg text-white placeholder:text-mute focus:border-gold focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="rounded-xl bg-gold px-6 py-3.5 text-base font-semibold text-ink hover:bg-gold-bright"
          >
            {newInviteLink ? 'Make another link' : 'Make an invite link'}
          </button>
        </form>
        {gym.invites.length > 0 ? (
          <details className="rounded-xl border border-line p-4">
            <summary className="cursor-pointer text-base text-white">Invites you’ve sent ({gym.invites.length})</summary>
            <ul className="mt-3 space-y-2 text-sm">
              {gym.invites.map((invite) => (
                <li key={invite.token} className="flex justify-between gap-4">
                  <span>{invite.email ?? 'Link (no email)'} · {timeAgo(invite.createdAt)}</span>
                  <span className={invite.used ? 'text-emerald-300' : 'text-mute'}>
                    {invite.used ? 'Joined ✓' : 'Not used yet'}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Step>

      <Step n={3} id="settings" title="Who can join?">
        {gym.canManage ? (
          <form action={setApprovalAction} className="space-y-3">
            {[
              {
                value: 'no',
                title: 'Everyone can join right away',
                body: 'Even people who find your gym by searching the app.',
                checked: !gym.requiresApproval,
              },
              {
                value: 'yes',
                title: 'Our code lets people straight in (recommended)',
                body: 'You approve anyone who found you by searching, and teens who sign up on their own.',
                checked: gym.requiresApproval,
              },
            ].map((option) => (
              <label
                key={option.value}
                className="flex cursor-pointer items-start gap-4 rounded-xl border border-line bg-elevated p-4 has-[:checked]:border-gold has-[:checked]:bg-gold/10"
              >
                <input
                  type="radio"
                  name="required"
                  value={option.value}
                  defaultChecked={option.checked}
                  className="mt-1.5 h-5 w-5 accent-[#D4AF37]"
                />
                <span>
                  <span className="block text-lg font-semibold text-white">{option.title}</span>
                  <span className="block text-base text-mute">{option.body}</span>
                </span>
              </label>
            ))}
            <button
              type="submit"
              className="rounded-xl bg-gold px-6 py-3 text-base font-semibold text-ink hover:bg-gold-bright"
            >
              Save
            </button>
          </form>
        ) : (
          <p>
            {gym.requiresApproval
              ? 'Your gym code lets adults straight in. A coach approves people who found you by searching, and teens who sign up on their own.'
              : 'Everyone can join right away.'}{' '}
            Your gym owner can change this.
          </p>
        )}
      </Step>

      {gym.canManage ? (
        <details className="rounded-2xl border border-line bg-surface p-6">
          <summary className="cursor-pointer text-base text-white">
            Problem? Someone has your code who shouldn’t
          </summary>
          <div className="mt-4 space-y-4 text-base leading-7 text-mute">
            <p>
              Make a new code. The old code stops working right away. People who already joined stay
              joined. You’ll need to reprint your front-desk sign.
            </p>
            <form action={newCodeAction}>
              <button
                type="submit"
                className="rounded-xl border border-red-400/50 px-5 py-3 text-base text-red-200 hover:bg-red-500/10"
              >
                Make a new code
              </button>
            </form>
          </div>
        </details>
      ) : null}
    </div>
  );
}
