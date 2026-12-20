// Usage: node qa/crawl-next.mjs <baseUrl> <outDir> <loginButtonText> <seed routes comma-separated>
import { chromium } from 'playwright';
import fs from 'node:fs';
const [base, out, loginText, seeds] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();
const issues = [];
let current = '';
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push({ url: current, kind: 'console.' + m.type(), text: m.text().slice(0, 600) }); });
page.on('pageerror', (e) => issues.push({ url: current, kind: 'pageerror', text: String(e).slice(0, 800) }));
page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(base)) issues.push({ url: current, kind: 'http' + r.status(), text: r.url() }); });
current = base + '/login';
await page.goto(current, { waitUntil: 'networkidle' });
await page.screenshot({ path: `${out}/login.png` });
const btn = page.getByRole('button', { name: new RegExp(loginText, 'i') });
if (await btn.count()) { await Promise.all([page.waitForLoadState('networkidle'), btn.first().click()]); await page.waitForTimeout(1500); }
issues.push({ url: current, kind: 'info', text: 'after login at ' + page.url() });
const queue = seeds.split(',').map((s) => s.trim()).filter(Boolean);
const seen = new Set();
const results = [];
let n = 0;
while (queue.length && n < 160) {
  const path = queue.shift();
  if (seen.has(path)) continue; seen.add(path); n++;
  current = base + path;
  let status = 0, title = '', h1 = '', err = '';
  try {
    const resp = await page.goto(current, { waitUntil: 'networkidle', timeout: 45000 });
    status = resp ? resp.status() : 0;
    await page.waitForTimeout(400);
    title = await page.title();
    h1 = (await page.locator('h1').first().textContent({ timeout: 2000 }).catch(() => '')) || '';
    const body = (await page.locator('body').innerText().catch(() => '')).slice(0, 4000);
    if (/Application error|Unhandled Runtime Error|Internal Server Error|This page could not be found|NaN|undefined|\[object Object\]|Invalid Date/.test(body)) {
      const m = body.match(/.{0,80}(Application error|Unhandled Runtime Error|Internal Server Error|This page could not be found|NaN|undefined|\[object Object\]|Invalid Date).{0,80}/);
      issues.push({ url: current, kind: 'suspicious-text', text: m ? m[0] : '' });
    }
    const safe = path.replace(/[^a-z0-9]+/gi, '_').slice(0, 80) || 'root';
    await page.screenshot({ path: `${out}/${String(n).padStart(3, '0')}_${safe}.png`, fullPage: true });
    const links = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href')));
    for (const l of links) {
      if (!l || !l.startsWith('/') || l.startsWith('//')) continue;
      const p = l.split('#')[0];
      if (!seen.has(p) && !queue.includes(p)) queue.push(p);
    }
  } catch (e) { err = String(e).slice(0, 300); issues.push({ url: current, kind: 'navfail', text: err }); }
  results.push({ path, status, finalUrl: page.url(), title, h1: h1.trim().slice(0, 100), err });
}
fs.writeFileSync(`${out}/results.json`, JSON.stringify({ results, issues }, null, 2));
console.log(JSON.stringify(results.filter(r => r.status >= 400 || r.err), null, 1));
console.log('ISSUES', issues.length);
for (const i of issues) console.log(i.kind, i.url, '|', i.text.replace(/\s+/g, ' ').slice(0, 300));
await browser.close();
