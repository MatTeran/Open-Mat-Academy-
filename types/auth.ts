export interface AuthCredentials {
  email: string;
  password: string;
}

/** What someone tells us when they make an account. */
export interface NewProfile {
  fullName: string;
  age: AgeAnswer;
}

/** What we keep from the age question. Never the birthday. */
export type AgeAnswer =
  | { ageGroup: 'adult' }
  | { ageGroup: 'teen'; parentPermission: string };

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
  expiresAt: number;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string | null;
  /** Missing until the person has answered the age question. */
  ageGroup?: AgeAnswer['ageGroup'];
}
