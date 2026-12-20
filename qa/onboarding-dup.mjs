// Usage: node qa/onboarding-dup.mjs <baseUrl>
import { chromium } from 'playwright';
const base = process.argv[2];
const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') console.log('console.error', m.text().slice(0, 300)); });
await page.goto(base + '/login', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Enter as platform ops/i }).click();
await page.waitForURL(/overview/);
async function provision(org, academy, loc) {
  await page.goto(base + '/onboarding/new', { waitUntil: 'networkidle' });
  await page.fill('input[name=organizationName]', org);
  await page.fill('input[name=academyName]', academy);
  await page.fill('input[name=locationName]', loc);
  await Promise.all([page.waitForLoadState('networkidle'), page.locator('form button[type=submit], form button').last().click()]);
  await page.waitForTimeout(2000);
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  console.log(`\n=== provision org="${org}" academy="${academy}" -> ${page.url()}\n${body.slice(0, 700)}`);
}
await provision('QA Org One', 'Duplicate Gym', 'Main');
await provision('QA Org Two', 'Duplicate Gym', 'Second');
await provision('QA Org Three', '柔術', 'Main');
await provision('QA Org Four', '柔術', 'Other');
await page.goto(base + '/academies', { waitUntil: 'networkidle' });
const html = await page.content();
console.log('\nCount "Duplicate Gym" on /academies:', (html.match(/Duplicate Gym/g) || []).length);
console.log('Links to academy-duplicate-gym:', (html.match(/academies\/academy-duplicate-gym"/g) || []).length);
console.log('Links to /academies/academy-":', (html.match(/academies\/academy-"/g) || []).length);
await page.goto(base + '/academies/academy-duplicate-gym', { waitUntil: 'networkidle' });
console.log('\n=== detail\n' + (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 1500));
await page.goto(base + '/orgs/org-qa-org-two', { waitUntil: 'networkidle' });
console.log('\n=== org two\n' + (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 800));
await browser.close();
