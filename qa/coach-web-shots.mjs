import { chromium } from 'playwright';

const base = 'http://localhost:3000';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

async function shot(name, url, opts = {}) {
  await page.goto(base + url, { waitUntil: 'networkidle' });
  if (opts.before) await opts.before();
  const buf = await page.screenshot({ type: 'jpeg', quality: 55, fullPage: true });
  const b64 = buf.toString('base64');
  console.log(`SHOT-BEGIN ${name} ${b64.length}`);
  for (let i = 0; i < b64.length; i += 8000) console.log(`SHOT ${name} ${b64.slice(i, i + 8000)}`);
  console.log(`SHOT-END ${name}`);
}

await shot('login', '/login');
await page.click('text=Continue as Coach Rivera');
await page.waitForURL('**/command-center');
await shot('dashboard', '/command-center');
await shot('add', '/members/add');
// Make an invite link
await page.fill('input[name=email]', 'sam@example.com');
await page.click('text=Make an invite link');
await page.waitForFunction(() => location.search.includes('invite='), null, { timeout: 15000 });
await page.waitForTimeout(500);
await shot('add-invite', page.url().replace(base, ''));
await page.click('text=Let them in >> nth=0');
await page.waitForFunction(() => location.search.includes('done=approved'), null, { timeout: 15000 });
await page.waitForTimeout(500);
await shot('add-approved', page.url().replace(base, ''));
await shot('sign', '/print/join-sign');
await shot('join', '/join?code=K7M2QX');
await page.setViewportSize({ width: 390, height: 844 });
await shot('add-mobile', '/members/add');
console.log('PAGE ERRORS:', JSON.stringify(errors));
await browser.close();
