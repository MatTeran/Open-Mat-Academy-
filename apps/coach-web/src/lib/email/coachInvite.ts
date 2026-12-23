import { emailHtml, escapeHtml } from './layout';

export interface CoachInvite {
  gym: string;
  inviter: string | null;
  link: string;
}

/** "Maria Lopez invited you to coach at Open Mat Academy" */
export function coachInviteSubject({ gym, inviter }: Pick<CoachInvite, 'gym' | 'inviter'>): string {
  const line = inviter ? `${inviter} invited you to coach at ${gym}` : `${gym} invited you to coach`;
  return line.replace(/[\r\n]+/g, ' ');
}

export function coachInviteHtml(invite: CoachInvite): string {
  const gym = escapeHtml(invite.gym);
  const who = invite.inviter ? `${escapeHtml(invite.inviter)} or ${gym}` : gym;
  return emailHtml({
    heading: escapeHtml(coachInviteSubject(invite)),
    body: `${gym} uses My Gi to run its classes. As a coach, you&rsquo;ll use it for:`,
    points: [
      { title: 'Your classes.', text: 'See who&rsquo;s reserved and who&rsquo;s here.' },
      { title: 'Check-in.', text: 'Students scan a code at the door.' },
      { title: 'Your students.', text: 'Track attendance, stripes and belts.' },
    ],
    button: { label: 'Join as a coach', href: escapeHtml(invite.link) },
    note: 'It&rsquo;s free for coaches and takes about two minutes. This invite is good for 7 days.',
    footer: `Don&rsquo;t know ${who}? You can ignore this email.`,
  });
}

export function coachInviteText(invite: CoachInvite): string {
  return `${coachInviteSubject(invite)}.

${invite.gym} uses My Gi to run its classes. As a coach, you'll see who's reserved, check students in, and track attendance, stripes and belts.

Join as a coach: ${invite.link}

It's free for coaches. This invite is good for 7 days.
`;
}
