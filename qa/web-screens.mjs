// Opens the Coach website's public pages and the Staff page at phone size (sample data).
// Usage: node qa/web-screens.mjs <shots-dir>   (site running on http://localhost:3100)
import { join } from 'node:path';

import { chromium } from 'playwright';

const site = 'http://localhost:3100';
const shots = process.argv[2];
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
const page = await context.newPage();
let failed = 0;
const test = async (name, run) => {
  try {
    await run();
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name} — ${String(error.message).split('\n')[0]}`);
  }
};
const shot = async (name) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.screenshot({ path: join(shots, `web-${name}.png`), fullPage: true });
  if (wide > 1) throw new Error(`page is ${wide}px wider than the phone`);
};
const token = '0123456789abcdef0123456789abcdef';
const open = async (path, text) => {
  await page.goto(`${site}${path}`);
  await page.getByText(text).first().waitFor({ timeout: 10000 });
};

await test('Web: coach invite page', async () => {
  await open(`/coach-invite?token=${token}`, 'Coach at 209 Jiu Jitsu');
  await shot('invite');
  await page.getByLabel('Your name').fill('Casey Coach');
  await page.getByRole('button', { name: 'Join as a coach' }).click();
  await page.getByRole('heading', { name: 'Check your email' }).waitFor();
  await shot('invite-sent');
});
await test('Web: emailed links wait for a tap', async () => {
  await open('/auth/confirm?token_hash=pkce_0123456789abcdef&type=email&to=openmat://', 'Confirm your email');
  await shot('confirm-app');
  await open('/auth/confirm?token_hash=pkce_0123456789abcdef&type=recovery&to=openmat://auth/reset', 'Choose a new password');
  await open('/auth/confirm?token_hash=pkce_0123456789abcdef&type=recovery&to=https://admin.my-gi.app/auth/callback', 'Choose a new password');
  const href = await page.getByRole('link', { name: 'Continue' }).getAttribute('href');
  if (!href?.startsWith('https://admin.my-gi.app/auth/callback?')) throw new Error('Command Center link goes to the wrong place');
  await open('/auth/confirm?error=expired&type=recovery&to=openmat://auth/reset', 'That link has expired');
  await shot('expired');
});
await test('Web: a slow link shows it is working and ignores extra taps', async () => {
  await open('/auth/confirm?token_hash=pkce_0123456789abcdef&type=email&to=https://coach.my-gi.app/auth/callback', 'You’re almost in');
  let posts = 0;
  await page.route('**/auth/confirm**', async (route) => {
    if (route.request().method() === 'POST') {
      posts += 1;
      await new Promise((done) => setTimeout(done, 1500));
      return route.abort();
    }
    return route.continue();
  });
  const button = page.getByRole('button');
  await button.click();
  await page.getByText('One moment…').waitFor({ timeout: 1200 });
  if (await button.isEnabled()) throw new Error('button can be tapped again');
  await button.click({ force: true, timeout: 500 }).catch(() => undefined);
  await page.waitForTimeout(1800);
  await page.unroute('**/auth/confirm**');
  if (posts !== 1) throw new Error(`sent ${posts} times`);
});
await test('Web: on a phone, coaches choose the app or the website', async () => {
  const phone = await browser.newPage({ viewport: { width: 393, height: 852 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' });
  await phone.goto(`${site}/auth/confirm?token_hash=pkce_0123456789abcdef&type=email&to=https://coach.my-gi.app/auth/callback`);
  const href = await phone.getByRole('link', { name: 'Open the Coach app' }).getAttribute('href');
  if (href !== 'openmat-coach://sign-in?token_hash=pkce_0123456789abcdef') throw new Error(`wrong app link: ${href}`);
  await phone.getByRole('button', { name: 'Continue on the website' }).waitFor();
  await phone.screenshot({ path: join(shots, 'web-choose.png') });
  await phone.close();
  await open('/auth/confirm?token_hash=pkce_0123456789abcdef&type=email&to=https://coach.my-gi.app/auth/callback', 'Continue to My Gi');
  if (await page.getByText('Open the Coach app').count()) throw new Error('a computer was offered the phone app');
  await open('/coach-invite/welcome', 'You’re on the team');
  await shot('welcome');
});
await test('Web: privacy policy is public and complete', async () => {
  await context.clearCookies();
  await open('/privacy', 'Privacy policy');
  const words = await page.locator('main').innerText();
  if (/\[[A-Z ]{4,}\]/.test(words)) throw new Error('a blank was left in the policy');
  await shot('privacy');
});
await test('Web: a parent says yes for a teen', async () => {
  await open('/parent-ok', 'This link isn’t active');
  await open(`/parent-ok?token=${'a1'.repeat(24)}`, 'Is it OK for your teen');
  await shot('parent-ok');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Yes, they can use My Gi' }).click();
  await page.getByRole('heading', { name: 'Thank you' }).waitFor({ timeout: 10000 });
  await shot('parent-thanks');
});
await test('Web: new password needs a real reset link', async () => {
  await open('/auth/new-password', 'That link has expired');
});
await test('Web: new password page', async () => {
  await context.addCookies([{ name: 'my-gi-reset', value: 'member-app', url: `${site}/auth/new-password` }]);
  await open('/auth/new-password?error=match', 'Choose a new password');
  await shot('new-password');
  await open('/auth/done?from=member-app&did=password', 'Your new password is saved');
  await shot('done');
});
await test('Web: owner invites a coach from Staff', async () => {
  await context.clearCookies();
  await page.goto(`${site}/login`);
  await page.getByRole('button').first().click();
  await page.waitForURL(/command-center/);
  await open('/settings/staff', 'Invite a coach');
  await page.getByLabel('Coach’s email').fill('new.coach@example.com');
  await page.getByRole('button', { name: 'Send invite' }).click();
  await page.getByRole('heading', { name: 'Waiting to join' }).waitFor({ timeout: 10000 });
  await shot('staff');
  await page.getByRole('button', { name: 'Cancel invite' }).first().click();
  await page.getByText('Invite cancelled').waitFor();
});
await test('Web: a new gym adds its logo and banner', async () => {
  const picture = Buffer.from(
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 600;
      const pen = c.getContext('2d');
      pen.fillStyle = '#8E2C25';
      pen.fillRect(0, 0, 900, 600);
      pen.fillStyle = '#FFFFFF';
      pen.font = 'bold 220px sans-serif';
      pen.fillText('209', 250, 380);
      return c.toDataURL('image/png').split(',')[1];
    }),
    'base64',
  );
  await open('/start/look?code=K7M2QX', 'Make it yours');
  await shot('look-empty');
  await page.getByLabel('Add your logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: picture });
  await page.getByText('Fit your logo in the circle').waitFor();
  await page.getByLabel('Zoom').fill('1.5');
  await shot('look-fit');
  await page.getByRole('button', { name: 'Use this logo' }).click();
  await page.getByLabel('Add a banner').setInputFiles({ name: 'mats.png', mimeType: 'image/png', buffer: picture });
  await page.getByRole('button', { name: 'Use this banner' }).click();
  await page.getByAltText('Your logo').waitFor();
  await page.getByAltText('Your banner').waitFor();
  await shot('look-done');
  await page.getByRole('button', { name: 'Looks good' }).click();
  await page.getByRole('heading', { name: 'Your gym is ready' }).waitFor({ timeout: 10000 });
  await open('/settings/branding', 'Your gym’s page');
  await shot('look-settings');
});
await test('Web: a class on two days, then change and cancel it', async () => {
  await open('/schedule/new', 'New class');
  // Filled in once the page is ready for taps. Before that, a tap reloads the form blank.
  await page.waitForFunction(() => document.querySelector('input[name=today]')?.value);
  await page.getByLabel('Class name').fill('Little Lions');
  await page.getByRole('button', { name: 'Add class' }).click();
  await page.getByText('Pick at least one day.').first().waitFor();
  await page.getByRole('button', { name: 'Tuesday' }).click();
  await page.getByRole('button', { name: 'Thursday' }).click();
  await page.getByText('Every Tuesday and Thursday, until you stop it.').waitFor();
  await shot('class-new');
  await page.getByRole('button', { name: 'Add class' }).click();
  await page.waitForURL(/\/schedule$/);
  await page.goto(`${site}/schedule?view=list`);
  const link = page.getByRole('row').filter({ hasText: 'Little Lions' }).first().getByRole('link', { name: 'Roster' });
  await page.goto(`${site}${await link.getAttribute('href')}`);
  await page.getByText('Every week').first().waitFor();
  const roster = page.url();
  await page.goto(`${roster}/edit`);
  await page.getByText('Change which classes?').waitFor();
  await shot('class-change');
  await page.getByLabel('Class name').fill('Big Lions');
  await page.getByRole('button', { name: /^Every class from/ }).click();
  await page.getByRole('heading', { name: 'Big Lions' }).waitFor();
  await page.goto(`${roster}/cancel`);
  await page.getByText('Cancel which classes?').waitFor();
  await shot('class-cancel');
  await page.getByRole('button', { name: /^Every class from/ }).click();
  await page.waitForURL(/\/schedule$/);
});
await browser.close();
process.exit(failed ? 1 : 0);
