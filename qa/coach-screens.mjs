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
const shot = (name) => page.screenshot({ path: join(shotDir, `${name}.png`) });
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
for (const name of ['Dashboard', 'Schedule', 'Members']) {
  await test(`Coach: ${name} opens`, async () => { await tab(new RegExp(name, 'i')); await shot(`coach-05-${name.toLowerCase()}`); });
}
await test('Coach: no crashes while clicking through', async () => must(errors.length === 0, errors[0]));

console.log(`\nSUMMARY ${failed} failed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
