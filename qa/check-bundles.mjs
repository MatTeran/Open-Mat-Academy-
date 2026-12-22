// Fails if a finished app bundle isn't wired to the database, or carries a password.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MUST_HAVE = ['https://bundle-check.example', 'sb_publishable_bundlecheck'];
const MUST_NOT_HAVE = ['owner-password-must-not-ship', 'OpenMat2026!'];

function bundleText(dir) {
  let text = '';
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) text += bundleText(path);
    else if (/\.(js|hbc)$/.test(name)) text += readFileSync(path, 'latin1');
  }
  return text;
}

let failed = 0;
for (const dir of process.argv.slice(2)) {
  const text = bundleText(dir);
  const label = dir.split('/').pop();
  const check = (ok, message) => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: ${message}`);
    if (!ok) failed += 1;
  };
  check(text.length > 100000, `bundle built (${Math.round(text.length / 1024)} KB)`);
  for (const value of MUST_HAVE) check(text.includes(value), `includes setting ${value}`);
  for (const value of MUST_NOT_HAVE) check(!text.includes(value), 'no password in the bundle');
}
process.exit(failed ? 1 : 0);
