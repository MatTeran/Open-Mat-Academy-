// Usage: node qa/member-web.mjs <baseUrl> <outDir> <isoTime>
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base, out, iso] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, timezoneId: 'America/Los_Angeles' });
const page = await ctx.newPage();
await page.clock.install({ time: new Date(iso) });
const log = [];
const note = (k, t) => { log.push(`${k}: ${t}`); console.log(k + ':', t); };
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) note('console.' + m.type(), m.text().slice(0, 500)); });
page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 800)));
page.on('dialog', async (d) => { note('dialog', d.message()); await d.accept(); });
let step = 0;
const shot = async (name) => { step++; await page.screenshot({ path: `${out}/${String(step).padStart(2, '0')}_${name}.png`, fullPage: true }); const txt = await page.locator('body').innerText().catch(() => ''); fs.writeFileSync(`${out}/${String(step).padStart(2, '0')}_${name}.txt`, txt); console.log(`\n=== [${step}] ${name}\n` + txt.replace(/\s+/g, ' ').slice(0, 1400)); };
const tryClick = async (re, opts = {}) => {
  const loc = page.getByText(re, { exact: false });
  const n = await loc.count();
  for (let i = 0; i < n; i++) { const el = loc.nth(opts.last ? n - 1 - i : i); if (await el.isVisible().catch(() => false)) { await el.click({ timeout: 5000 }).catch((e) => note('clickfail', String(e).slice(0, 200))); await page.waitForTimeout(opts.wait ?? 900); return true; } }
  note('notfound', String(re)); return false;
};
const run = async (name, fn) => { try { await fn(); } catch (e) { note('stepfail ' + name, String(e).slice(0, 400)); await shot('fail_' + name).catch(() => {}); } };
await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(3000);
await shot('start');
await run('guest', async () => {
  if (!(await page.getByText(/Continue as Guest/i).count())) { await tryClick(/^(Sign In|Log in|Get started|I already have an account)$/i, { wait: 1500 }); }
  await tryClick(/Continue as Guest/i, { wait: 3000 });
  await shot('home');
});
await run('home-reserve', async () => {
  const btn = page.getByRole('button', { name: /Reserve/i }).first();
  if (await btn.count()) { await btn.click(); await page.waitForTimeout(2500); }
  else note('home', 'no reserve button on home');
  await shot('home_after_reserve');
});
await run('schedule', async () => {
  await tryClick(/^Schedule$/, { wait: 2000, last: true });
  await shot('schedule');
  const reserve = page.getByRole('button', { name: /^Reserve$/ });
  note('reserveButtons', String(await reserve.count()));
  if (await reserve.count()) {
    await reserve.first().click(); await page.waitForTimeout(1200); await shot('picker');
    await tryClick(/Reserve \d spot/i, { wait: 1500 });
    await shot('after_picker');
  }
  await tryClick(/My classes/i, { wait: 1000 });
  await shot('my_classes');
  await tryClick(/All classes/i, { wait: 800 });
  // Try a day earlier in the week (Monday) - past class
  await tryClick(/^Mon$/i, { wait: 1200 });
  await shot('monday');
  const r2 = page.getByRole('button', { name: /^Reserve$/ });
  if (await r2.count()) { await r2.first().click(); await page.waitForTimeout(1200); await tryClick(/Reserve \d spot/i, { wait: 1500 }); }
  await shot('monday_after_reserve');
  await tryClick(/My classes/i, { wait: 1000 });
  await shot('my_classes_after_monday');
  await tryClick(/All classes/i, { wait: 800 });
  // Week view
  await tryClick(/^Week$/i, { wait: 1200 });
  await shot('week_view');
});
await run('reload-persist', async () => {
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(3000);
  await shot('after_reload');
});
await run('profile-family', async () => {
  await tryClick(/^Profile$/, { wait: 2000, last: true });
  await shot('profile');
  await tryClick(/Linked Family|Family/i, { wait: 1500 });
  await shot('family');
  await tryClick(/^Add family member$/i, { wait: 1200 });
  await shot('family_sheet');
  await tryClick(/Add to my account/i, { wait: 800 });
  await shot('family_empty_name');
  const input = page.getByPlaceholder(/Mia Teran/i);
  if (await input.count()) { await input.fill('   Leo  QA  '); await tryClick(/Add to my account/i, { wait: 1000 }); }
  await shot('family_added');
  await tryClick(/Unlink|Remove/i, { wait: 1200 });
  await shot('after_unlink_attempt');
});
fs.writeFileSync(`${out}/log.txt`, log.join('\n'));
await browser.close();
