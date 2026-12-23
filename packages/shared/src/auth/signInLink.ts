/** Emailed sign-in links open the Coach app at openmat-coach://sign-in?token_hash=… */
export const SIGN_IN_PATH = 'sign-in';

export function parseSignInLink(url: string | null | undefined): string | null {
  const match = /^openmat-coach:\/\/\/?sign-in\/?\?(?:[^#]*&)?token_hash=([A-Za-z0-9_-]{16,200})(?:[&#]|$)/.exec(url ?? '');
  return match ? match[1] : null;
}
