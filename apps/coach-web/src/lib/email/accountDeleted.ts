import { emailHtml, escapeHtml } from './layout';

const CONTACT = 'valley.mat1@gmail.com';
const contact = { label: 'Contact us', href: `mailto:${CONTACT}` };
const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ');

export interface Email {
  subject: string;
  html: string;
  text: string;
}

export function accountDeletedEmail(): Email {
  return {
    subject: 'Your My Gi account is deleted',
    html: emailHtml({
      heading: 'Your account is deleted',
      body: 'Your My Gi account and the personal information in it are gone. Backup copies clear within 30 days.',
      button: contact,
      note: 'This doesn&rsquo;t cancel your gym membership or dues. Talk to your gym about those.',
      footer: 'Didn&rsquo;t do this? Contact us right away.',
    }),
    text: `Your My Gi account and the personal information in it are gone. Backup copies clear within 30 days.

This doesn't cancel your gym membership or dues. Talk to your gym about those.

Didn't do this? Contact us right away: ${CONTACT}
`,
  };
}

export function newOwnerEmail(gym: string): Email {
  return {
    subject: oneLine(`You now own ${gym} on My Gi`),
    html: emailHtml({
      heading: `You now own ${escapeHtml(gym)} on My Gi`,
      body: 'The last owner deleted their account and handed the gym to you. Students and classes stay as they are.',
      button: { label: 'Open my gym', href: 'https://coach.my-gi.app' },
      note: 'Owners can invite coaches and change the gym&rsquo;s settings.',
      footer: `Weren&rsquo;t expecting this? Contact us at ${CONTACT}.`,
    }),
    text: `You now own ${gym} on My Gi. The last owner deleted their account and handed the gym to you. Students and classes stay as they are.

Open your gym: https://coach.my-gi.app

Weren't expecting this? Contact us at ${CONTACT}
`,
  };
}

export function gymClosedEmail(gym: string): Email {
  return {
    subject: oneLine(`${gym} closed its My Gi account`),
    html: emailHtml({
      heading: `${escapeHtml(gym)} closed its My Gi account`,
      body: 'You can&rsquo;t book classes or check in there through My Gi any more. Ask your gym how classes will work from now on.',
      button: contact,
      note: 'Your own My Gi account still works. You can join another gym in the app.',
      footer: 'This doesn&rsquo;t cancel your gym membership or dues. Talk to your gym about those.',
    }),
    text: `${gym} closed its My Gi account. You can't book classes or check in there through My Gi any more. Ask your gym how classes will work from now on.

Your own My Gi account still works. You can join another gym in the app. This doesn't cancel your gym membership or dues.
`,
  };
}
