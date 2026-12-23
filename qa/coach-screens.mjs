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
await test('Coach: sign-in offers an email link first, password if wanted', async () => {
  await shot('coach-00-sign-in');
  must(!(await page.getByPlaceholder('Your password').count()), 'password box shows by default');
  await page.getByRole('button', { name: 'Email me a sign-in link' }).waitFor();
  await page.getByRole('button', { name: 'Use my password' }).click();
  await page.getByPlaceholder('Your password').waitFor();
  await page.getByRole('button', { name: 'Email me a link instead' }).click();
});
await test('Coach: sample gym opens', async () => {
  await page.getByRole('button', { name: /sample gym/i }).first().click();
  await page.waitForTimeout(2500);
  await shot('coach-01-dashboard');
});
await test('Coach: More > Digital Check-In has the QR button', async () => {
  await tab(/more/i);
  await page.getByText('Digital Check-In').filter({ visible: true }).first().click();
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
  await page.setViewportSize({ width: 1180, height: 820 });
  await tap('Start check-in');
  await see('No phone? Check in here');
  await page.waitForTimeout(600);
  await shot('kiosk-1-start');
  must(!(await page.getByRole('tab', { name: /members/i }).filter({ visible: true }).count()), 'students can reach the other tabs');
  const box = await page.getByRole('button', { name: '0', exact: true }).filter({ visible: true }).last().boundingBox();
  must(box.y + box.height <= 820, 'number pad runs off the iPad');
});
await test('iPad check-in: a wrong PIN says so, a right one checks in', async () => {
  await press('9998');
  await see(/didn.t match/);
  await press('1234');
  await see('Emma is checked in');
  await shot('kiosk-2-done');
  await tap('Next person');
  await press('1234');
  await see('Emma is already checked in');
  await tap('Next person');
});
await test('iPad check-in: a parent PIN lists the family', async () => {
  await press('5678');
  await see('Who’s training?');
  await shot('kiosk-3-family');
  await tap('Check in 2');
  await see(/Emma and Chris are checked in|Chris and Emma are checked in/);
  await page.waitForTimeout(5600);
  await see('Enter your 4-digit PIN');
});
await test('iPad check-in: typing a name shows first name and last initial', async () => {
  await tap('My name');
  await spell('SMI');
  await see('Sarah S.');
  await shot('kiosk-4-name');
  const words = await page.locator('body').innerText();
  must(!/Sarah Smith|Emma Smith/.test(words), 'full names are showing');
  const box = await page.getByRole('button', { name: 'Delete letter' }).filter({ visible: true }).boundingBox();
  must(box.y + box.height <= 820, 'keyboard runs off the iPad');
  await tap(/Check in Sarah S\./);
  await see('Sarah is checked in');
  await tap('Not you? Undo');
  await see('Enter your 4-digit PIN');
});
await test('iPad check-in: works upright and on a small iPad', async () => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.waitForTimeout(700);
  await shot('kiosk-5-upright');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(700);
  await tap('My name');
  await shot('kiosk-6-small');
  const box = await page.getByRole('button', { name: 'Delete letter' }).filter({ visible: true }).boundingBox();
  must(box.y + box.height <= 768, 'keyboard runs off a small iPad');
  await tap('PIN');
});
await test('iPad check-in: only the coach PIN gets out', async () => {
  await tap('Coaches: leave this screen');
  await press('1234');
  await see(/isn.t the coach PIN/);
  await shot('kiosk-7-exit');
  await press('2468');
  await see('When someone uses their name');
  await page.setViewportSize({ width: 393, height: 852 });
  await page.waitForTimeout(600);
  await page.getByText('Back', { exact: true }).filter({ visible: true }).last().click();
  await page.waitForTimeout(600);
});
for (const name of ['Dashboard', 'Schedule', 'Members']) {
  await test(`Coach: ${name} opens`, async () => { await tab(new RegExp(name, 'i')); await shot(`coach-05-${name.toLowerCase()}`); });
}
await test('Coach: a student page shows their check-in PIN', async () => {
  await page.getByText('Alex Chen').filter({ visible: true }).first().click();
  await page.getByText('Check-in PIN').filter({ visible: true }).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await shot('kiosk-8-student-pin');
  await tap('Give Alex a new PIN');
});
await test('Coach: no text is cut off', async () => must(clipped.size === 0, [...clipped].join(', ')));
await test('Coach: no crashes while clicking through', async () => must(errors.length === 0, errors[0]));

console.log(`\nSUMMARY ${failed} failed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
