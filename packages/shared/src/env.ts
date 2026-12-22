/**
 * Public app settings for Expo (`EXPO_PUBLIC_*`) and Next.js (`NEXT_PUBLIC_*`).
 * Each name must be written out in full: both tools copy the values into the
 * finished app by finding that exact text. A dynamic lookup is empty on phones
 * and in browsers. CI checks the built bundle (qa/check-bundles.mjs).
 */
const supabasePublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  '';

const supabaseUrl =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';

function readDevFlag(): boolean {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV) {
    return process.env.NODE_ENV !== 'production';
  }
  try {
    // Expo defines __DEV__ at runtime; avoid TS hard dependency for web.
    return Boolean((globalThis as { __DEV__?: boolean }).__DEV__);
  } catch {
    return false;
  }
}

export const env = {
  supabaseUrl,
  supabaseAnonKey: supabasePublishableKey,
  stripePublishableKey:
    process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ??
    '',
  isDev: readDevFlag(),
} as const;

export function assertSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}

export function assertStripeConfigured(): boolean {
  return Boolean(env.stripePublishableKey);
}
