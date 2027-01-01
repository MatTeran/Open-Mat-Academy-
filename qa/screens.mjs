// Clicks through the exported Member app (sample data, guest mode) in a phone-sized browser.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const [webDir, shotDir] = process.argv.slice(2);
mkdirSync(shotDir, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.jpg': 'image/jpeg' };
const server = createServer((req, res) => {
  const path = join(webDir, decodeURIComponent(req.url.split('?')[0]));
  const file = existsSync(path) && statSync(path).isFile() ? path : join(webDir, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(4173);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, colorScheme: 'light' });
page.setDefaultTimeout(8000);
const errors = [];
// Push notifications don't exist in a browser; that error can't happen on a phone.
page.on('pageerror', (error) => { if (!/ExpoNotifications/.test(error.message)) errors.push(error.message); });

let failed = 0;
async function test(name, run) {
  try {
    await run();
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    await page.screenshot({ path: join(shotDir, `FAILED-${name.replace(/[^a-z]+/gi, '-').slice(0, 50)}.png`) });
    console.log(`FAIL  ${name} — ${String(error.message).split('\n')[0]}`);
  }
}

/** Phones slice off letters taller than their line. A browser hides that, so measure it. */
const cutOff = () => page.evaluate(() => {
  const bad = new Set();
  for (const el of document.querySelectorAll('*')) {
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('');
    if (!/[A-Za-z0-9]/.test(text) || !el.getClientRects().length) continue;
    const css = getComputedStyle(el);
    const line = parseFloat(css.lineHeight);
    if (line && line < parseFloat(css.fontSize) * 1.08) bad.add(`"${text.slice(0, 24)}" (${css.fontSize} text in a ${css.lineHeight} line)`);
  }
  return [...bad];
});
const clipped = new Set();
const shot = async (name) => { for (const item of await cutOff()) clipped.add(item); await page.screenshot({ path: join(shotDir, `${name}.png`) }); };
const must = (ok, message) => { if (!ok) throw new Error(message); };
const tab = async (name) => { await page.getByRole('tab', { name }).or(page.getByRole('link', { name })).filter({ visible: true }).last().click(); await page.waitForTimeout(900); };

/** WCAG contrast between an element's text and the first solid background behind it. */
const contrast = (locator) => locator.evaluate((el) => {
  const parse = (c) => (c.match(/[\d.]+/g) ?? []).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const leaf = [...el.querySelectorAll('*'), el].find((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) ?? el;
  const fg = parse(getComputedStyle(leaf).color);
  let node = leaf, bg = [255, 255, 255];
  while (node) { const c = parse(getComputedStyle(node).backgroundColor); if (c.length && (c[3] ?? 1) > 0.9) { bg = c; break; } node = node.parentElement; }
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
});

await page.goto('http://localhost:4173/');
await page.waitForTimeout(3500);
await shot('01-sign-in');

await test('Sign-in screen has no pre-filled email or password', async () => {
  for (const input of await page.locator('input').all()) must((await input.inputValue()) === '', 'a sign-in box is pre-filled');
});
await test('Sign-in screen has no developer text', async () => {
  must(!/supabase|\.env|prefilled/i.test(await page.locator('body').innerText()), 'developer wording is showing');
});
await test('Guest can open the app', async () => {
  await page.getByRole('button', { name: /guest|sample|look around/i }).first().click();
  await page.waitForTimeout(2500);
  await shot('02-home');
});

await test('Schedule: Reserve button is readable and big enough to tap', async () => {
  await tab(/schedule/i);
  // Next week, so classes are never in the past.
  await page.getByRole('button', { name: 'Show next week' }).click();
  await page.waitForTimeout(700);
  await shot('03-schedule');
  const button = page.getByRole('button', { name: /^reserve a spot/i }).first();
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  must(box.height >= 44, `button is only ${Math.round(box.height)} px tall`);
  must(box.width >= 200, `button is only ${Math.round(box.width)} px wide`);
  const ratio = await contrast(button);
  must(ratio >= 4.5, `text contrast is only ${ratio.toFixed(1)}:1`);
});
await test('Schedule: only Jiu Jitsu classes and no Band App notes', async () => {
  const text = await page.locator('body').innerText();
  must(!/band app/i.test(text), 'Band App note is showing');
  must(!/boxing|muay thai|tae kwon|peak performance|wrestling/i.test(text), 'a non Jiu Jitsu class is showing');
});
await test('Schedule: reserving a class shows it as reserved', async () => {
  await page.getByRole('button', { name: /^reserve a spot/i }).first().click();
  await page.waitForTimeout(900);
  const confirm = page.getByRole('button', { name: /reserve \d+ spot/i });
  if (!(await confirm.count())) {
    const you = page.getByText('You', { exact: true }).last();
    if (await you.count()) { await you.click(); await page.waitForTimeout(300); }
  }
  if (await confirm.count()) await confirm.first().click();
  await page.waitForTimeout(1500);
  await shot('04-reserved');
  must(/reserved/i.test(await page.locator('body').innerText()), 'class did not change to reserved');
});

await test('Log: each training partner is one row', async () => {
  await tab(/^log/i);
  await page.waitForTimeout(800);
  await page.getByRole('radio', { name: 'Show charts' }).first().click();
  await page.waitForTimeout(700);
  const row = page.getByRole('button', { name: /rounds?\. open details/i }).first();
  await row.scrollIntoViewIfNeeded();
  await shot('05-partners');
  const box = await row.boundingBox();
  must(box.height < 90, `row is ${Math.round(box.height)} px tall, so it is stacking`);
});
await test('Log: each technique is one row', async () => {
  const row = page.getByRole('button', { name: /in 8 weeks.*open details/i }).first();
  await row.scrollIntoViewIfNeeded();
  await shot('06-techniques');
  const box = await row.boundingBox();
  must(box.height < 90, `row is ${Math.round(box.height)} px tall, so it is stacking`);
});

await test('Settings: delete my account explains, checks twice, and the sample gym stays', async () => {
  await tab(/profile/i);
  await page.getByRole('button', { name: /^Settings/ }).filter({ visible: true }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Delete my account' }).filter({ visible: true }).last().click();
  await page.getByText('Delete your account?').waitFor();
  await page.waitForTimeout(500);
  await shot('16-delete');
  await page.getByRole('button', { name: 'Continue to delete' }).click();
  const forever = page.getByRole('button', { name: 'Delete forever' });
  must(await forever.isDisabled(), 'can delete without typing DELETE');
  await page.locator('input').filter({ visible: true }).last().fill('delete');
  await shot('16-delete-confirm');
  await forever.click();
  await page.getByText('This is the sample gym, so nothing was deleted.').waitFor();
  await page.getByRole('button', { name: 'Done' }).filter({ visible: true }).last().click();
  await page.waitForTimeout(600);
});
await test('Profile: adding a child with a kids belt works', async () => {
  await tab(/profile/i);
  await shot('07-profile');
  await page.getByText('Linked Family').filter({ visible: true }).first().click();
  await page.waitForTimeout(700);
  const family = await page.locator('body').innerText();
  must(/Emma Smith/.test(family), 'sample family is missing');
  must(!/\bMia\b|Teran/.test(family), 'old sample names are still showing');
  await page.getByRole('button', { name: 'Add family member' }).first().click();
  await page.waitForTimeout(700);
  await page.getByPlaceholder(/emma/i).fill('Test Kid');
  await page.getByText('Grey', { exact: true }).last().click();
  await shot('08-add-child');
  const save = page.getByText('Add to my account');
  const box = await save.boundingBox();
  must(box.y + box.height <= 852, 'Save button is off the screen');
  await save.click();
  await page.waitForTimeout(900);
  await shot('09-child-saved');
  must(/Test Kid/.test(await page.locator('body').innerText()), 'child was not added');
});
await test('Community, Journey and dark mode open without problems', async () => {
  await page.getByRole('button', { name: 'Back' }).filter({ visible: true }).first().click();
  await page.waitForTimeout(700);
  await tab(/community/i);
  await shot('10-community');
  await page.emulateMedia({ colorScheme: 'dark' });
  await tab(/schedule/i);
  await shot('11-schedule-dark');
  const ratio = await contrast(page.getByRole('button', { name: /^reserve a spot/i }).filter({ visible: true }).first());
  must(ratio >= 4.5, `dark mode button contrast is only ${ratio.toFixed(1)}:1`);
});
await page.emulateMedia({ colorScheme: 'light' });
const text = () => page.locator('body').innerText();
await test('Sample gym: a full class offers the waitlist', async () => {
  await tab(/schedule/i);
  for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']) {
    if (await page.getByRole('button', { name: /join the waitlist/i }).filter({ visible: true }).count()) break;
    await page.getByText(day, { exact: true }).filter({ visible: true }).first().click().catch(() => undefined);
    await page.waitForTimeout(500);
  }
  must(await page.getByRole('button', { name: /join the waitlist/i }).filter({ visible: true }).count(), 'no class offers a waitlist');
});
await test('Sample gym: contact card shows on the schedule', async () => {
  must(/CONTACT THE GYM/i.test(await text()), 'contact card is missing');
});
await test('Sample gym: QR check-in shows the checked-in screen', async () => {
  await page.getByRole('button', { name: 'Try QR check-in' }).filter({ visible: true }).first().click();
  await page.getByText('Who’s here?').waitFor();
  await page.waitForTimeout(500);
  await shot('12-qr-who');
  await page.getByRole('button', { name: /^Check in / }).last().click();
  await page.getByText(/checked in$/).first().waitFor();
  await page.waitForTimeout(700);
  await shot('12-qr-checked-in');
  await page.getByRole('button', { name: 'Done' }).last().click();
  await page.waitForTimeout(500);
});
await test('Sample gym: My Progress and promotions have data', async () => {
  await tab(/profile/i);
  await page.getByText('My Progress').filter({ visible: true }).first().click();
  await page.getByText(/Belt journey/i).filter({ visible: true }).first().waitFor();
  await shot('13-my-progress');
});
await test('Scanning the sample code with the phone camera works', async () => {
  const phone = await browser.newPage({ viewport: { width: 393, height: 852 } });
  await phone.goto('http://localhost:4173/c/sample?n=1');
  await phone.waitForTimeout(3000);
  await phone.getByRole('button', { name: /guest|sample|look around/i }).first().click();
  await phone.getByText('Who’s here?').waitFor({ timeout: 8000 });
  await phone.waitForTimeout(500);
  await phone.screenshot({ path: join(shotDir, '14-scan-who.png') });
  await phone.getByRole('button', { name: /^Check in / }).last().click();
  await phone.getByText(/checked in$/).first().waitFor({ timeout: 8000 });
  await phone.screenshot({ path: join(shotDir, '14-scan-done.png') });
  await phone.close();
});
// The age question, on a phone of its own. The website's answers are stand-ins.
const signUp = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, colorScheme: 'light' });
const young = await signUp.newPage();
young.setDefaultTimeout(8000);
young.on('pageerror', (error) => { if (!/ExpoNotifications/.test(error.message)) errors.push(error.message); });
let parentSaid = 'waiting';
let asked = '';
await signUp.route('**/api/parent-permission**', (route) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (route.request().url().endsWith('/status')) return route.fulfill({ headers: cors, json: { status: parentSaid } });
  asked = route.request().postData() ?? asked;
  return route.fulfill({ headers: cors, json: { secret: 'f0'.repeat(24) } });
});
const seen = () => young.locator('body').innerText();
const pick = async (field, value) => {
  await young.getByRole('button', { name: new RegExp(`^${field},`) }).filter({ visible: true }).click();
  await young.getByRole('button', { name: value, exact: true }).filter({ visible: true }).click();
  await young.waitForTimeout(500);
};
const born = async (month, year) => {
  await pick('Month', month);
  await pick('Year', String(year));
  await young.getByRole('button', { name: 'Continue', exact: true }).filter({ visible: true }).click();
};
const thisYear = new Date().getFullYear();
await test('Sign-up asks for age first, and needs an answer', async () => {
  await young.goto('http://localhost:4173/');
  await young.waitForTimeout(3000);
  await young.getByRole('button', { name: 'New here? Make an account' }).click();
  await young.getByText('When were you born?').waitFor();
  await young.waitForTimeout(600);
  await young.screenshot({ path: join(shotDir, '15-age-question.png') });
  await young.getByRole('button', { name: 'Continue', exact: true }).click();
  await young.getByText('Choose a month and a year.').waitFor();
  must(!/13|under|old enough/i.test(await seen()), 'the question hints at the age limit');
});
await test('Under 13: told how a parent adds them', async () => {
  await born('May', thisYear - 9);
  await young.getByText('A parent can add you').waitFor();
  await young.screenshot({ path: join(shotDir, '16-age-under-13.png') });
  await young.getByRole('button', { name: 'A parent is here now' }).click();
});
await test('Teen: a parent has to say yes by email', async () => {
  await born('May', thisYear - 15);
  await young.getByText('Get a parent’s OK').waitFor();
  await young.screenshot({ path: join(shotDir, '17-age-parent-email.png') });
  await young.getByPlaceholder('parent@email.com').fill('Parent@Example.com');
  await young.getByRole('button', { name: 'Send the link' }).click();
  await young.getByText('Waiting for their OK').waitFor();
  await young.screenshot({ path: join(shotDir, '18-age-waiting.png') });
  must(asked === '{"email":"parent@example.com"}', `sent more than the email: ${asked}`);
  await young.waitForTimeout(6000);
  must(/Waiting for their OK/.test(await seen()), 'moved on without a yes');
});
await test('Teen: closing the app keeps their place, and a yes lets them in', async () => {
  await young.reload();
  await young.waitForTimeout(3000);
  await young.getByRole('button', { name: 'New here? Make an account' }).click();
  await young.getByText('Waiting for their OK').waitFor();
  parentSaid = 'approved';
  await young.getByText('Make your account').waitFor({ timeout: 9000 });
});
await test('Adult: goes straight to making an account', async () => {
  await young.evaluate(() => localStorage.clear());
  await young.reload();
  await young.waitForTimeout(3000);
  await young.getByRole('button', { name: 'New here? Make an account' }).click();
  await born('March', thisYear - 30);
  await young.getByText('Make your account').waitFor();
});
// The rest of signing up, with stand-in answers from the server.
await test('Sign-up: name, email, a code, who’s training, kids, gym, all set', async () => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'chris@example.com', app_metadata: {}, user_metadata: { full_name: 'Chris Smith', age_group: 'adult' }, created_at: new Date().toISOString() };
  const jwt = ['{"alg":"HS256"}', JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }), 'x'].map((part) => Buffer.from(part).toString('base64url')).join('.');
  const sent = {};
  let joined = false;
  let letIn = false;
  await signUp.route('**/auth/v1/**', (route) => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
    if (url.includes('/otp')) { sent.otp = route.request().postDataJSON(); return route.fulfill({ headers: cors, json: {} }); }
    if (url.includes('/verify')) {
      if (route.request().postDataJSON().token !== '481920') return route.fulfill({ status: 403, headers: cors, json: { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' } });
      return route.fulfill({ headers: cors, json: { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user } });
    }
    return route.fulfill({ headers: cors, json: user });
  });
  await signUp.route('**/rest/v1/**', (route) => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers: cors });
    const gym = { academy_id: 'g1', academy_name: '209 Jiu Jitsu', city: 'Modesto', state: 'CA', requires_approval: true };
    if (url.includes('rpc/search_academies')) return route.fulfill({ headers: cors, json: [gym] });
    if (url.includes('rpc/gym_look')) return route.fulfill({ headers: cors, json: { academy_id: 'g1', name: '209 Jiu Jitsu', address: '120 Main Street', city: 'Modesto', state: 'CA', logo_path: null, banner_path: null, welcome_message: 'Glad you’re here. Pick a first class.', waits: false, coaches: ['Coach Rivera'] } });
    if (url.includes('rpc/join_academy') && route.request().postDataJSON().p_join_code) {
      if (route.request().postDataJSON().p_join_code !== 'K7M2QX') return route.fulfill({ status: 400, headers: cors, json: { code: 'P0002', message: 'We could not find that academy' } });
      letIn = true;
      return route.fulfill({ headers: cors, json: [{ ...gym, membership_status: 'active', role: 'member' }] });
    }
    if (url.includes('rpc/join_academy')) { joined = true; return route.fulfill({ headers: cors, json: [{ ...gym, membership_status: 'pending', role: 'member' }] }); }
    if (url.includes('rpc/save_family_plan')) { sent.plan = route.request().postDataJSON(); return route.fulfill({ headers: cors, json: 2 }); }
    if (url.includes('rpc/gym_week')) return route.fulfill({ headers: cors, json: [{ id: 'c1', title: 'Kids Jiu Jitsu', starts_at: new Date(Date.now() + 86_400_000).toISOString() }] });
    if (url.includes('rpc/')) return route.fulfill({ headers: cors, json: joined ? [{ academy_id: 'g1', academy_name: '209 Jiu Jitsu', role: 'member', status: letIn ? 'active' : 'pending', membership_status: letIn ? 'active' : 'pending' }] : [] });
    return route.fulfill({ headers: cors, json: joined && url.includes('academy_memberships') ? [{ academy_id: 'g1', role: 'member', status: letIn ? 'active' : 'pending', academies: { name: '209 Jiu Jitsu' } }] : [] });
  });
  const click = async (name) => { await young.getByRole('button', { name }).filter({ visible: true }).last().click(); await young.waitForTimeout(500); };
  const snap = (name) => young.screenshot({ path: join(shotDir, `${name}.png`) });
  // Signing in without an account: the code screen offers to make one, and keeps the email.
  await click('I already have an account');
  await young.getByPlaceholder('you@email.com').filter({ visible: true }).last().fill('chris@example.com');
  await click('Email me a code');
  await young.getByText('New to My Gi?').waitFor();
  must(sent.otp?.create_user === false, 'signing in tried to make an account');
  await snap('19-sign-in-code');
  await click('Make an account');
  if (await young.getByText('Make your account').filter({ visible: true }).count() === 0) await born('March', thisYear - 30);
  await young.getByText('Make your account').filter({ visible: true }).last().waitFor();
  must((await young.getByPlaceholder('you@email.com').filter({ visible: true }).last().inputValue()) === 'chris@example.com', 'the email was not carried over');
  await young.getByPlaceholder('First and last name').filter({ visible: true }).last().fill('Chris Smith');
  await young.getByPlaceholder('you@email.com').filter({ visible: true }).last().fill('chris@example.com');
  await snap('20-make-account');
  await click('Email me a code');
  await young.getByText('Type the code').waitFor();
  must(sent.otp?.create_user === true && sent.otp?.data?.age_group === 'adult', `asked for the wrong thing: ${JSON.stringify(sent.otp)}`);
  await young.getByLabel('6-digit code').fill('111111');
  await young.getByText(/That code didn.t work/).waitFor();
  await snap('21-code-wrong');
  await click('Wrong email? Fix it');
  must((await young.getByPlaceholder('First and last name').filter({ visible: true }).last().inputValue()) === 'Chris Smith', 'going back lost their name');
  await click('Email me a code');
  await young.getByLabel('6-digit code').fill('481920');
  await young.getByText('What brings you to My Gi?').waitFor();
  await young.waitForTimeout(500);
  await snap('22-who');
  await click(/^I’m a parent/);
  await young.getByText('Add your kids').waitFor();
  await click('Done');
  await young.getByText('Type your child’s name.').waitFor();
  await young.getByPlaceholder('First and last name').first().fill('Emma Smith');
  await click('Add another child');
  await young.getByPlaceholder('First and last name').last().fill('Leo Smith');
  await snap('23-kids');
  await click('Done');
  await young.getByText('Find your gym').waitFor();
  await click(/209 Jiu Jitsu/);
  await snap('24-gym');
  await click('Join 209 Jiu Jitsu');
  await young.getByText('Waiting for your gym to say yes').waitFor();
  await young.waitForTimeout(500);
  await snap('25-waiting');
  must(sent.plan?.p_trains === false && sent.plan?.p_kids?.join() === 'Emma Smith,Leo Smith', `kids were not saved: ${JSON.stringify(sent.plan)}`);
  await young.getByText('Kids Jiu Jitsu').waitFor();
  await young.getByPlaceholder('6 letters and numbers').fill('wrong1');
  await click('Use this code');
  await young.getByText(/That code didn.t work/).waitFor();
  await young.getByPlaceholder('6 letters and numbers').fill('k7m2qx');
  await click('Use this code');
  await young.getByText('Welcome, Chris').waitFor();
  await young.getByText('Glad you’re here. Pick a first class.').waitFor();
  await young.waitForTimeout(500);
  await snap('26-welcome');
  await click('Pick a class');
  await young.getByText('Welcome, Chris').waitFor({ state: 'detached' });
  await young.waitForTimeout(800);
  await snap('27-schedule-first');
  // Local events, near wherever the phone is (Tracy here).
  await signUp.grantPermissions(['geolocation']);
  await signUp.setGeolocation({ latitude: 37.74, longitude: -121.43 });
  const soon = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  const happening = (id, title, city, lat, long, days, groups = ['1']) => ({ id, title, url: `https://smoothcomp.com/en/event/${id}`, eventPeriod: soon(days), location_city: city, location_lat: lat, location_long: long, startdate: soon(days), enddate: soon(days), categoryGroups: groups });
  await signUp.route('**/smoothcomp.com/**', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'text/html', body: `<script>events = ${JSON.stringify([
    happening(1, 'BJJ Tour East Bay', 'Fremont, CA', 37.53, -121.92, 20),
    happening(2, 'Guard passing seminar', 'Stockton, CA', 37.96, -121.29, 9),
    happening(3, 'Central Valley Championships', 'Clovis, CA', 36.82, -119.7, 15),
    happening(4, 'Judo Open', 'San Jose, CA', 37.33, -121.89, 5, ['26']),
  ])};</script>` }));
  await young.getByRole('tab', { name: /home/i }).filter({ visible: true }).first().click();
  await young.getByLabel(/^Local events/).click();
  await young.getByText('BJJ Tour East Bay').waitFor({ timeout: 20000 });
  await young.getByText('Guard passing seminar').waitFor();
  must((await young.getByText('Judo Open').count()) === 0, 'another sport is listed');
  must((await young.getByText('Central Valley Championships').count()) === 0, 'an event past 100 miles is listed');
  await young.waitForTimeout(1200);
  await snap('28-local-events');
  await click('250 miles');
  await young.getByText('Central Valley Championships').waitFor();
});
await test('No text is cut off', async () => must(clipped.size === 0, [...clipped].join(', ')));
await test('No crashes while clicking through', async () => must(errors.length === 0, errors[0]));

console.log(`\nSUMMARY ${failed} failed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
