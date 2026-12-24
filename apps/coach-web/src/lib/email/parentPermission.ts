import { emailHtml, escapeHtml } from './layout';

export const PARENT_SUBJECT = 'A teen needs your OK to use My Gi';

/** We don't know the teen's name yet: they can't make an account until the parent says yes. */
export function parentPermissionHtml(link: string): string {
  return emailHtml({
    heading: 'Is it OK for your teen to use My Gi?',
    body: 'My Gi is the app their Brazilian Jiu Jitsu gym uses. A teen told us you&rsquo;re their parent or guardian.',
    points: [
      { title: 'What they can do.', text: 'See the class schedule, save a spot, check in and follow their belts.' },
      { title: 'What we keep.', text: 'Their name, email, classes and belts. Never their birthday.' },
      { title: 'Who sees it.', text: 'Their gym&rsquo;s coaches. Students at their gym can find their name, and they can turn that off in Settings.' },
    ],
    button: { label: 'Read more and answer', href: escapeHtml(link) },
    note: 'Nothing happens until you say yes. This link is good for 7 days.',
    footer: 'Don&rsquo;t know what this is about? Ignore this email and no account will be made.',
  });
}

export function parentPermissionText(link: string): string {
  return `Is it OK for your teen to use My Gi?

My Gi is the app their Brazilian Jiu Jitsu gym uses. A teen told us you're their parent or guardian. They can see the class schedule, save a spot, check in and follow their belts.

Read more and answer: ${link}

Nothing happens until you say yes. This link is good for 7 days. Don't know what this is about? Ignore this email.
`;
}
