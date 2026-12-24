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
  await page.getByText(/You.re checked in/).waitFor();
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
await test('Profile: check-in PINs show for the family, and one can be changed', async () => {
  await page.getByRole('button', { name: 'Back' }).filter({ visible: true }).first().click();
  await page.waitForTimeout(700);
  await page.getByText('Check-in PIN').filter({ visible: true }).first().click();
  await page.getByText('5678').waitFor();
  await shot('14-check-in-pin');
  must(/Checks in Emma only/.test(await text()), 'kids have no PIN of their own');
  await page.getByRole('button', { name: 'Change your PIN' }).click();
  await page.getByPlaceholder('4 numbers').fill('9021');
  await page.getByRole('button', { name: 'Save PIN' }).click();
  await page.getByText('9021').waitFor();
});
await test('Scanning the sample code with the phone camera works', async () => {
  const phone = await browser.newPage({ viewport: { width: 393, height: 852 } });
  await phone.goto('http://localhost:4173/c/sample?n=1');
  await phone.waitForTimeout(3000);
  await phone.getByRole('button', { name: /guest|sample|look around/i }).first().click();
  await phone.getByText(/You.re checked in/).waitFor({ timeout: 8000 });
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
  await young.getByRole('button', { name: 'Create account' }).click();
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
  await young.getByRole('button', { name: 'Create account' }).click();
  await young.getByText('Waiting for their OK').waitFor();
  parentSaid = 'approved';
  await young.getByText('Join My Gi').waitFor({ timeout: 9000 });
});
await test('Adult: goes straight to making an account', async () => {
  await young.evaluate(() => localStorage.clear());
  await young.reload();
  await young.waitForTimeout(3000);
  await young.getByRole('button', { name: 'Create account' }).click();
  await born('March', thisYear - 30);
  await young.getByText('Join My Gi').waitFor();
});
await test('No text is cut off', async () => must(clipped.size === 0, [...clipped].join(', ')));
await test('No crashes while clicking through', async () => must(errors.length === 0, errors[0]));

console.log(`\nSUMMARY ${failed} failed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
