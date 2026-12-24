export const APP_NAME = 'My Gi';
export const APP_TAGLINE = 'Train with intention.';

export const AUTH_SPLASH_DURATION_MS = 1600;

/** Academy metadata shown in the Member app (display-only brand). */
export const ACADEMY = {
  name: 'My Gi',
  brandName: 'My Gi',
  discipline: 'Brazilian Jiu-Jitsu',
  city: 'Central Valley, CA',
  address: '3200 Naglee Rd, STE #106, Tracy CA',
  phone: '(209) 752-8013',
  website: 'openmatacademy.com',
} as const;

/** Coach Web address: gym sign-up, calendar files and check-in links. */
export const PRIVACY_URL = 'https://my-gi.app/privacy';
/** Until support@my-gi.app can receive mail. */
export const HELP_EMAIL = 'valley.mat1@gmail.com';
export const COACH_WEB_URL = process.env.EXPO_PUBLIC_COACH_WEB_URL ?? 'https://coach.my-gi.app';
