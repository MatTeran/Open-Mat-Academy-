import type { Email } from './accountDeleted';
import { emailHtml, escapeHtml } from './layout';

/** Where new sign-ups are announced. Change this when mat@my-gi.app is ready. */
export const SIGNUP_INBOX = 'valley.mat1@gmail.com';

export interface EarlyAccessSignup {
  name: string;
  email: string;
  gym: string;
  role: 'student' | 'parent';
  gymOnMyGi: 'yes' | 'no' | 'unsure';
  hasIphone: boolean;
}

const ON_MY_GI = { yes: 'Yes', no: 'Not yet', unsure: 'Not sure' };

/** Tells us someone joined the early access list on the website. */
export function earlyAccessEmail(person: EarlyAccessSignup): Email {
  const role = person.role === 'parent' ? 'Parent' : 'Student';
  const facts: [string, string][] = [
    ['Name:', person.name],
    ['Email:', person.email],
    ['Gym:', person.gym],
    ['Gym on My Gi:', ON_MY_GI[person.gymOnMyGi]],
    ['iPhone or iPad:', person.hasIphone ? 'Yes' : 'Didn’t say'],
  ];
  return {
    subject: `Early access: ${person.name}, ${person.gym}`.replace(/[\r\n]+/g, ' '),
    html: emailHtml({
      heading: 'Someone wants to try My Gi',
      body: `${role}, from the website.`,
      points: facts.map(([title, text]) => ({ title, text: escapeHtml(text) })),
      button: { label: 'Write back', href: `mailto:${encodeURIComponent(person.email)}` },
      note: 'They&rsquo;re saved on the early access list.',
      footer: 'Sent because someone filled out the form on the My Gi website.',
    }),
    text: `Someone wants to try My Gi. ${role}, from the website.

${facts.map(([title, text]) => `${title} ${text}`).join('\n')}

They're saved on the early access list.
`,
  };
}
