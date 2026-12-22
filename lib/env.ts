/**
 * Public app settings. Each name must be written out in full as
 * `process.env.EXPO_PUBLIC_…`: Expo copies them into the finished app by
 * finding that exact text. A dynamic lookup (process.env[name]) works while
 * developing but is empty on phones, which silently leaves the app on sample
 * data. CI builds the real bundle and checks this (qa/check-bundles.mjs).
 */
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  /** Publishable key (sb_publishable_...) or legacy anon JWT */
  supabaseAnonKey:
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
    '',
  stripePublishableKey: process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
  isDev: __DEV__,
} as const;

export function assertSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}

export function assertStripeConfigured(): boolean {
  return Boolean(env.stripePublishableKey);
}
