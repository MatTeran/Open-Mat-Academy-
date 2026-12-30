// Clicks through the exported Coach app (sample data, guest mode) in a phone-sized browser.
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
}).listen(4174);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, colorScheme: 'light' });
// Always a Tuesday evening, so "today's" classes don't depend on when this runs.
await page.clock.install({ time: new Date('2026-12-29T18:30:00') });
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

await page.goto('http://localhost:4174/');
await page.waitForTimeout(3500);
await test('Coach: sign-in offers a code first, password if wanted', async () => {
  await shot('coach-00-sign-in');
  must(!(await page.getByPlaceholder('Your password').count()), 'password box shows by default');
  await page.getByRole('button', { name: 'Email me a code' }).waitFor();
  await page.getByRole('button', { name: 'Use my password' }).click();
  await page.getByPlaceholder('Your password').waitFor();
  await page.getByRole('button', { name: 'Email me a code instead' }).click();
});
await test('Coach: sample gym opens', async () => {
  await page.getByRole('button', { name: /sample gym/i }).first().click();
  await page.waitForTimeout(2500);
  await page.getByText('You’re looking at a sample gym. Nothing here is real.').waitFor();
  await page.getByRole('button', { name: 'Sign in to your gym' }).waitFor();
  await shot('coach-01-dashboard');
});
await test('Coach: new students, kids included, get in with one tap', async () => {
  await page.getByText('3 new students are waiting').filter({ visible: true }).first().waitFor();
  await page.getByRole('button', { name: 'See who’s waiting' }).filter({ visible: true }).first().click();
  await page.getByText('Parent of Mila and Owen').waitFor();
  await page.waitForTimeout(600);
  await shot('coach-01b-new-students');
  // One tap for the grown-ups. The teen still gets a look.
  await page.getByRole('button', { name: 'Let both in' }).click();
  await page.getByRole('button', { name: 'Let Dana Brooks in' }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Let Noah Tran in' }).click();
  await page.getByText('Used your code, with Emma and Leo').waitFor();
  await page.getByText('Nobody is waiting. You’re all caught up.').waitFor();
  await page.getByText('Back', { exact: true }).filter({ visible: true }).last().click();
  await page.waitForTimeout(600);
  const words = await page.locator('body').innerText();
  must(!/\b\d{2}:\d{2}–\d{2}:\d{2}/.test(words), 'a time is not written like 5:30 PM');
});
await test('Coach: the gym’s page and the invite code', async () => {
  await tab(/more/i);
  await page.getByText('Your gym’s page', { exact: true }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: 'Add your logo' }).waitFor();
  await page.waitForTimeout(500);
  await shot('coach-01c-gym-page');
  await page.getByText('Back', { exact: true }).filter({ visible: true }).last().click();
  await page.waitForTimeout(600);
  await page.getByText('Invite students', { exact: true }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: 'Send the link' }).waitFor();
  await page.waitForTimeout(500);
  await shot('coach-01d-invite');
  await page.getByText('Back', { exact: true }).filter({ visible: true }).last().click();
  await page.waitForTimeout(600);
});
await test('Coach: More > Check-in has the QR button', async () => {
  await tab(/more/i);
  await page.getByText('Check-in', { exact: true }).filter({ visible: true }).first().click();
  await page.waitForTimeout(900);
  await shot('coach-02-check-in');
  await page.getByRole('button', { name: /front-desk QR/i }).filter({ visible: true }).first().click();
  await page.waitForTimeout(1500);
});
await test('Coach: sample QR code is on screen', async () => {
  await page.getByText('Scan with your phone camera').filter({ visible: true }).waitFor();
  await shot('coach-03-qr');
});
await test('Coach: a pretend scan adds a student', async () => {
  const count = async () => Number(/(\d+)\s*\n?\s*checked in/.exec(await page.locator('body').innerText())?.[1]);
  const before = await count();
  await page.getByRole('button', { name: /pretend a student/i }).click();
  await page.waitForTimeout(1500);
  await shot('coach-04-arrived');
  must((await count()) === before + 1, `count went from ${before} to ${await count()}`);
});
await test('Coach: the QR screen fits a phone turned sideways', async () => {
  await page.setViewportSize({ width: 852, height: 393 });
  await page.waitForTimeout(1200);
  await shot('coach-06-sideways');
  const box = await page.getByLabel('Check-in QR code').filter({ visible: true }).first().boundingBox();
  must(box.y >= 0 && box.y + box.height <= 393, `code runs off the screen (${Math.round(box.y)} to ${Math.round(box.y + box.height)})`);
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.waitForTimeout(1200);
  await shot('coach-07-ipad');
  await page.setViewportSize({ width: 393, height: 852 });
  await page.waitForTimeout(1200);
});
await test('Coach: no countdown, and Show on a TV gives the steps', async () => {
  must(!/New code in/i.test(await page.locator('body').innerText()), 'countdown is still showing');
  await page.getByRole('button', { name: 'Show on a TV' }).click();
  await page.getByText('Plug a laptop into the TV').waitFor();
  await page.waitForTimeout(600);
  await shot('coach-08-tv-steps');
  await page.getByText('Back', { exact: true }).filter({ visible: true }).last().click();
  await page.waitForTimeout(600);
  await page.getByText('Back', { exact: true }).filter({ visible: true }).last().click();
  await page.waitForTimeout(600);
});
const press = async (digits) => { for (const d of digits) await page.getByRole('button', { name: d, exact: true }).filter({ visible: true }).last().click(); await page.waitForTimeout(700); };
const spell = async (word) => { for (const c of word) await page.getByRole('button', { name: c, exact: true }).filter({ visible: true }).last().click(); await page.waitForTimeout(600); };
const see = (words) => page.getByText(words).filter({ visible: true }).first().waitFor();
const tap = async (name) => { await page.getByRole('button', { name }).filter({ visible: true }).last().click(); await page.waitForTimeout(600); };
await test('iPad check-in: set a coach PIN and start', async () => {
  await tap('Set up iPad check-in');
  await page.getByPlaceholder('4 numbers').fill('2468');
  await shot('kiosk-0-setup');
  await page.setViewportSize({ width: 820, height: 1180 });
  await tap('Start check-in');
  await see('Tap your name');
  await page.waitForTimeout(900);
  await shot('kiosk-1-start');
  must(!(await page.getByRole('tab', { name: /members/i }).filter({ visible: true }).count()), 'students can reach the other tabs');
  const words = await page.locator('body').innerText();
  must(!/Emma Smith|\bPIN\b/.test(words), 'a full name or a PIN is showing');
  const box = await page.getByRole('button', { name: 'I’m not on the list' }).filter({ visible: true }).last().boundingBox();
  must(box.y + box.height <= 1180, 'buttons run off the iPad');
});
await test('iPad check-in: a kid taps their name, then the family', async () => {
  await tap('Emma S.');
  await see('Hi Emma!');
  await see('Anyone else here?');
  await shot('kiosk-2-done');
  await tap('Check in Leo S.');
  await see('Hi Emma and Leo!');
  await tap('Done');
  await see('Tap your name');
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Emma S., already here' }).filter({ visible: true }).waitFor();
  await shot('kiosk-3-here');
});
await test('iPad check-in: not booked, finds their name, and can undo', async () => {
  await tap('I’m not on the list');
  await spell('SMI');
  await see('Sarah S.');
  await shot('kiosk-4-name');
  must(!/Sarah Smith|Emma Smith/.test(await page.locator('body').innerText()), 'full names are showing');
  const box = await page.getByRole('button', { name: 'Delete letter' }).filter({ visible: true }).boundingBox();
  must(box.y + box.height <= 1180, 'keyboard runs off the iPad');
  await tap(/Check in Sarah S\./);
  await see('Hi Sarah!');
  await tap('Oops, that’s not me');
  await see('Tap your name');
});
await test('iPad check-in: first time here says hello and clears itself', async () => {
  await tap('First time here?');
  await see(/Say hi to a coach/);
  await page.waitForTimeout(8600);
  await see('Tap your name');
});
await test('iPad check-in: works sideways, on a small iPad and on a phone', async () => {
  for (const [name, width, height] of [['5-sideways', 1180, 820], ['6-small', 1024, 768], ['6-phone', 393, 852]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    await shot(`kiosk-${name}`);
    const list = await page.getByRole('button', { name: 'I’m not on the list' }).filter({ visible: true }).last().boundingBox();
    must(list.y + list.height <= height, `buttons run off at ${width}x${height}`);
    await tap('I’m not on the list');
    await shot(`kiosk-${name}-find`);
    const key = await page.getByRole('button', { name: 'Delete letter' }).filter({ visible: true }).boundingBox();
    must(key.y + key.height <= height, `keyboard runs off at ${width}x${height}`);
    await tap('Back');
  }
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.waitForTimeout(600);
});
await test('iPad check-in: only the coach PIN gets out', async () => {
  await tap('Coaches: leave this screen');
  await press('1234');
  await see(/isn.t the coach PIN/);
  await shot('kiosk-7-exit');
  await press('2468');
  await see('Start check-in');
  await page.setViewportSize({ width: 393, height: 852 });
  await page.waitForTimeout(600);
  await page.getByText('Back', { exact: true }).filter({ visible: true }).last().click();
  await page.waitForTimeout(600);
});
for (const name of ['Dashboard', 'Schedule', 'Members']) {
  await test(`Coach: ${name} opens`, async () => { await tab(new RegExp(name, 'i')); await shot(`coach-05-${name.toLowerCase()}`); });
}
const go = async (label) => { await page.getByText(label).filter({ visible: true }).first().click(); await page.waitForTimeout(700); };
await test('Coach: only finished tools show, the rest say Coming soon', async () => {
  await tab(/more/i);
  await see('Mark who’s here, iPad and QR code');
  await see('What’s next');
  await shot('coach-09-more');
  const words = await page.locator('body').innerText();
  must(!/Command Center|Media Library|Member Journey|Notifications/.test(words), 'an unfinished tool is still listed');
  must((words.match(/Coming soon/g) ?? []).length === 6, 'the Coming soon list is missing something');
  await tab(/create/i);
  await see('One time or every week');
  await shot('coach-09-add');
  must(!/Challenge|Technique/.test(await page.getByText('Add something').locator('xpath=ancestor::*[4]').first().innerText()), 'an unfinished thing can be added');
  await go('New class');
});
await test('Coach: a class on three days is added once', async () => {
  await see('How often?');
  await tap('Add class');
  await see('Give the class a name.');
  await page.getByPlaceholder('Kids Jiu Jitsu').filter({ visible: true }).fill('Little Lions');
  await tap('Add class');
  await see('Pick at least one day.');
  for (const day of ['Monday', 'Wednesday', 'Friday']) await page.getByRole('button', { name: day, exact: true }).filter({ visible: true }).click();
  await see('Every Monday, Wednesday and Friday');
  must(!(await page.getByText('Pick at least one day.').filter({ visible: true }).count()), 'the message stays after picking days');
  await page.waitForTimeout(400);
  await shot('coach-10-new-class');
  await tap('More options');
  await see('Who’s it for?');
  await shot('coach-10-options');
  await tap('Add class');
  await see('Added to your schedule');
  must((await page.getByText('Little Lions').filter({ visible: true }).count()) === 4, 'the next four classes are not listed');
  await shot('coach-10-added');
  await tap('Done');
});
const openLion = async () => {
  await tab(/schedule/i);
  await tap('Later week');
  await see('Next week');
  await page.getByRole('button', { name: /^Wed, / }).filter({ visible: true }).click();
  await page.waitForTimeout(500);
  await see('Little Lions');
  await shot('coach-10-next-week');
  await page.getByText('Little Lions').filter({ visible: true }).first().locator('xpath=ancestor::*[.//*[text()="Manage"]][1]').getByText('Manage').first().click();
  await page.waitForTimeout(700);
};
await test('Coach: change one weekly class or all of them', async () => {
  await openLion();
  await see('Change class');
  await tap('Change class');
  await page.locator('input[value="6:00 PM"]').filter({ visible: true }).fill('5:30 PM');
  await tap('Save changes');
  await see('Change which classes?');
  await page.waitForTimeout(400);
  await shot('coach-11-change');
  await tap(/^Every class from/);
  await see(/5:30 PM/);
});
await test('Coach: cancel a weekly class', async () => {
  await tap('Cancel class');
  await see('Cancel which classes?');
  await page.waitForTimeout(400);
  await shot('coach-12-cancel');
  await tap('Keep the class');
  await tap('Cancel class');
  await tap(/^Every class from/);
  await page.waitForTimeout(600);
  must(!(await page.getByText('Little Lions').filter({ visible: true }).count()), 'the class is still on the schedule');
});
await test('Coach: an owner deletes their account, choosing what happens to the gym', async () => {
  await tab(/more/i);
  await tap('Delete my account');
  await see('Delete your account?');
  await page.waitForTimeout(500);
  await shot('coach-06-delete');
  await tap('Continue to delete');
  await see('You own Sample gym');
  await shot('coach-06-delete-owner');
  await tap('Choose a coach');
  await tap('Hand the gym to Coach Kim');
  await see('Coach Kim becomes the owner of Sample gym.');
  const forever = page.getByRole('button', { name: 'Delete forever' }).filter({ visible: true }).last();
  must(await forever.isDisabled(), 'can delete without typing DELETE');
  await page.getByLabel('Type DELETE to confirm').or(page.locator('input')).filter({ visible: true }).last().fill('delete');
  await shot('coach-06-delete-confirm');
  await forever.click();
  await see('This is the sample gym, so nothing was deleted.');
  await tap('Done');
});
await test('Coach: no text is cut off', async () => must(clipped.size === 0, [...clipped].join(', ')));
await test('Coach: no crashes while clicking through', async () => must(errors.length === 0, errors[0]));

console.log(`\nSUMMARY ${failed} failed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
