import { canManageAcademy } from '@openmat/shared/auth/membership';

import { PendingButton } from '@/components/auth/PendingButton';
import { CopyButton } from '@/components/gym-access/CopyButton';
import { requireCoachSession } from '@/lib/auth/session';
import { siteOrigin } from '@/lib/gym-access/origin';
import { cleanLine } from '@/lib/gym-signup';
import { cancelInviteAction, inviteCoachAction, removeCoachAction } from '@/lib/staff/actions';
import { getStaff, roleLabel } from '@/lib/staff/service';

export const metadata = { title: 'Staff · My Gi' };

function daysLeft(iso: string): string {
  const days = Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
  return `${days} day${days === 1 ? '' : 's'} left`;
}

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireCoachSession();
  if (!canManageAcademy(session.memberships, session.academyId)) {
    return <p className="text-lg text-mute">Only an owner or manager can see and invite staff.</p>;
  }
  const params = await searchParams;
  const [{ staff, invites }, origin] = await Promise.all([getStaff(session), siteOrigin()]);
  const share = params.share ? invites.find((item) => item.email === params.share) : null;
  const done = params.sent
    ? `✓ Invite sent to ${cleanLine(params.sent, 200)}.`
    : params.done === 'cancelled'
      ? '✓ Invite cancelled. That link no longer works.'
      : params.done === 'removed'
        ? '✓ Removed. They can still use the app as a student.'
        : null;
  const message = cleanLine(params.message, 200);

  return (
    <div className="max-w-2xl space-y-8">
      <section>
        <h2 className="font-display text-2xl text-white">Invite a coach</h2>
        <p className="mt-2 text-base leading-7 text-mute">
          They’ll get an email from My Gi with your name and {session.academyName} on it.
        </p>
        {done ? (
          <p role="status" className="mt-4 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-lg text-emerald-200">
            {done}
          </p>
        ) : null}
        {message ? (
          <p role="alert" className="mt-4 rounded-2xl border border-red-400/40 bg-red-500/10 p-4 text-lg text-red-200">
            {message}
          </p>
        ) : null}
        {share ? (
          <div role="status" className="mt-4 space-y-3 rounded-2xl border border-gold/50 bg-gold/10 p-5">
            <p className="text-lg text-white">
              The invite for {share.email} is ready, but the email didn’t go out. Copy this link and send it to them:
            </p>
            <CopyButton value={`${origin}/coach-invite?token=${share.token}`} label="Copy invite link" />
          </div>
        ) : null}
        <form action={inviteCoachAction} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block flex-1 text-base font-medium text-white">
            Coach’s email
            <input
              name="email"
              type="email"
              required
              placeholder="coach@email.com"
              className="mt-2 w-full rounded-xl border border-line bg-elevated px-4 py-3 text-lg text-white placeholder:text-mute focus:border-gold focus:outline-none"
            />
          </label>
          <PendingButton pendingLabel="Sending…" className="rounded-xl bg-gold px-6 py-3.5 text-base font-semibold text-ink hover:bg-gold-bright">
            Send invite
          </PendingButton>
        </form>
      </section>

      {invites.length > 0 ? (
        <section>
          <h2 className="font-display text-2xl text-white">Waiting to join</h2>
          <ul className="mt-4 space-y-3">
            {invites.map((invite) => (
              <li
                key={invite.id}
                className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="break-words text-lg text-white">{invite.email}</p>
                  <p className="text-sm text-mute">{daysLeft(invite.expiresAt)}</p>
                </div>
                <form action={cancelInviteAction}>
                  <input type="hidden" name="id" value={invite.id} />
                  <button type="submit" className="rounded-xl border border-line px-4 py-2.5 text-base text-white hover:border-gold">
                    Cancel invite
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="font-display text-2xl text-white">Your staff</h2>
        <ul className="mt-4 space-y-3">
          {staff.map((person) => (
            <li
              key={person.membershipId}
              className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="text-lg font-semibold text-white">{person.name}</p>
                <p className="break-words text-sm text-mute">
                  {roleLabel(person.role)}
                  {person.email && person.email !== person.name ? ` · ${person.email}` : ''}
                </p>
              </div>
              {person.role === 'coach' ? (
                <details className="text-right">
                  <summary className="cursor-pointer list-none text-base text-mute hover:text-white">Remove</summary>
                  <form action={removeCoachAction} className="mt-2">
                    <input type="hidden" name="membershipId" value={person.membershipId} />
                    <button type="submit" className="rounded-xl border border-red-400/50 px-4 py-2.5 text-base text-red-200 hover:bg-red-500/10">
                      Yes, remove as coach
                    </button>
                  </form>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
