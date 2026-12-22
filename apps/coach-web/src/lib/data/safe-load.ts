import { unstable_rethrow } from 'next/navigation';

export type SafeLoadResult<T> = { ok: true; value: T } | { ok: false };

/**
 * Run a page's data load. Redirects / not-found still work; any other failure
 * is logged and returned as { ok: false } so the page can show a friendly
 * message instead of crashing the whole screen.
 */
export async function safeLoad<T>(label: string, load: () => Promise<T>): Promise<SafeLoadResult<T>> {
  try {
    return { ok: true, value: await load() };
  } catch (error) {
    unstable_rethrow(error);
    console.error(`[coach-web] ${label} failed to load`, error);
    return { ok: false };
  }
}
