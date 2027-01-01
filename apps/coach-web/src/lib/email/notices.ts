import type { Email } from './accountDeleted';
import { emailHtml, escapeHtml, SITE } from './layout';

export interface Notice {
  kind: 'joined' | 'waiting' | 'stuck';
  name: string;
  teen: boolean;
  /** Only for someone who's stuck. */
  email: string | null;
  /** They typed the code from their email. */
  finished: boolean;
  gym: string | null;
  to: string[];
}

const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ').slice(0, 150);

function joined({ name, gym }: Notice): Email {
  return {
    subject: oneLine(`${name} joined ${gym}`),
    html: emailHtml({
      heading: `${escapeHtml(name)} joined ${escapeHtml(gym ?? 'your gym')}`,
      body: 'They used your gym&rsquo;s code or invite, so they&rsquo;re already in. You don&rsquo;t need to do anything.',
      button: { label: 'See your students', href: `${SITE}/members` },
      note: 'Don&rsquo;t know them? In My Gi Coach, go to New students and tap Remove.',
      footer: 'Sent because you own this gym on My Gi.',
    }),
    text: `${name} joined ${gym}. They used your gym's code or invite, so they're already in. You don't need to do anything.

Don't know them? In My Gi Coach, go to New students and tap Remove.
`,
  };
}

function waiting({ name, teen, gym }: Notice): Email {
  const why = teen
    ? 'They’re a teen who signed up on their own, so a coach has to say yes first.'
    : 'They found your gym by searching, so a coach has to say yes first.';
  return {
    subject: oneLine(`${name} is waiting to join ${gym}`),
    html: emailHtml({
      heading: `${escapeHtml(name)} is waiting to join ${escapeHtml(gym ?? 'your gym')}`,
      body: `${why} They can&rsquo;t book until you let them in.`,
      button: { label: 'Let them in', href: `${SITE}/members/add` },
      note: 'Or open My Gi Coach on your phone. They&rsquo;re on your dashboard.',
      footer: 'Sent because you own this gym on My Gi.',
    }),
    text: `${name} is waiting to join ${gym}. ${why} They can't book until you let them in.

Let them in: ${SITE}/members/add
Or open My Gi Coach on your phone. They're on your dashboard.
`,
  };
}

function stuck({ name, email, finished }: Notice): Email {
  const where = finished
    ? 'They made an account an hour ago, but they haven’t picked a gym.'
    : 'They started an account an hour ago, but never typed the code we emailed them.';
  const tip = finished
    ? 'They may need a gym code.'
    : 'Check their email address for a typo, or ask them to look in spam.';
  return {
    subject: oneLine(`${name} may be stuck signing up`),
    html: emailHtml({
      heading: `${escapeHtml(name)} may be stuck`,
      body: where,
      points: [
        { title: 'Their email:', text: escapeHtml(email ?? '') },
        { title: 'What may help:', text: tip },
      ],
      button: { label: 'Write to them', href: `mailto:${encodeURIComponent(email ?? '')}` },
      note: 'They don&rsquo;t know we told you, so keep it friendly.',
      footer: 'Sent to you because you run My Gi. Gyms don&rsquo;t get this one.',
    }),
    text: `${name} may be stuck. ${where}

Their email: ${email}
What may help: ${tip}
`,
  };
}

export function noticeEmail(notice: Notice): Email {
  return { joined, waiting, stuck }[notice.kind](notice);
}
