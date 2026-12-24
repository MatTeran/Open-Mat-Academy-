// Writes the emails that Supabase sends. Run: node supabase/templates/build.mjs
// Then paste each file into Supabase > Authentication > Emails.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { emailHtml, SITE } from '../../apps/coach-web/src/lib/email/layout.ts';

const here = dirname(fileURLToPath(import.meta.url));
// Opens a My Gi page with one more tap, so it works on any device and email
// scanners that open links can't use it up.
const link = (type) =>
  `${SITE}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=${type}&amp;to={{ .RedirectTo }}`;
const once = 'The link works once and expires in an hour.';

// The apps ask for 6 numbers to type in, so their emails have no link to open the wrong app.
const inApp = '(or (eq .RedirectTo "openmat://code") (eq .RedirectTo "openmat-coach://code"))';
const code = {
  value: '{{ .Token }}',
  onlyIf: inApp,
  note: 'The code works once and expires in an hour. My Gi will never call or text you to ask for it.',
};
const say = (typed, tapped) => `{{ if ${inApp} }}${typed}{{ else }}${tapped}{{ end }}`;

const emails = {
  // Subject: Sign in to My Gi
  'sign-in': {
    heading: 'Welcome back',
    body: say('Type these numbers into the app to sign in.', 'Tap the button to sign in to My Gi. No password needed.'),
    button: { label: 'Sign in to My Gi', href: link('email') },
    code,
    note: once,
    footer: 'Didn&rsquo;t ask for this? You can ignore this email. Nobody can sign in without it.',
  },
  // Subject: Welcome to My Gi
  'confirm-sign-up': {
    heading: 'Welcome to My Gi',
    body: say('Type these numbers into the app to finish making your account.', '{{ if .Data.staff }}You&rsquo;re one tap away. Confirm your email and we&rsquo;ll take you right back to where you left off.{{ else }}You&rsquo;re one tap away. Confirm your email, then open the app to find your gym and reserve your first class.{{ end }}'),
    button: { label: 'Confirm my email', href: link('email') },
    code,
    note: once,
    footer: 'Didn&rsquo;t sign up for My Gi? You can ignore this email.',
  },
  // Subject: Reset your My Gi password
  'reset-password': {
    heading: 'Let&rsquo;s get you back in',
    body: 'Forgot your password? It happens. Tap the button to choose a new one.',
    button: { label: 'Choose a new password', href: link('recovery') },
    note: once,
    footer: 'Didn&rsquo;t ask for this? Your password hasn&rsquo;t changed, and you can ignore this email.',
  },
};

for (const [name, email] of Object.entries(emails)) {
  writeFileSync(join(here, `${name}.html`), emailHtml(email));
}
