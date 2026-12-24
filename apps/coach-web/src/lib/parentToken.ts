import { createHash, randomBytes } from 'node:crypto';

export const newToken = () => randomBytes(24).toString('hex');
export const fingerprint = (token: string) => createHash('sha256').update(token).digest('hex');

/** Our links and secrets are 48 letters and numbers. Anything else is ignored. */
export function cleanToken(value: unknown): string | null {
  return typeof value === 'string' && /^[a-f0-9]{48}$/.test(value) ? value : null;
}
