import { cookies } from 'next/headers';

import type { LinkSource } from './confirmLink';

/** Set only by a password-reset link, so an open session alone can't change a password. */
export const RESET_COOKIE = 'my-gi-reset';
const SOURCES: LinkSource[] = ['member-app', 'coach-app', 'web'];

export async function resetSource(): Promise<LinkSource | null> {
  const value = (await cookies()).get(RESET_COOKIE)?.value;
  return SOURCES.find((item) => item === value) ?? null;
}
