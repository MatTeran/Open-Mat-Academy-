import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  createGuestSession,
  GUEST_USER,
  readGuestFlag,
  writeGuestFlag,
} from '../auth/guest';
import { createDemoSession, findDemoAccount } from '../demo/accounts';
import {
  getSession,
  onAuthStateChange,
  saveAgeAnswer,
  sendCode as sendCodeRequest,
  signInWithEmail,
  signOut as signOutRequest,
  verifyCode as verifyCodeRequest,
} from '../../services/supabase/auth';
import { isSupabaseConfigured } from '../../services/supabase/client';
import type {
  AgeAnswer,
  AuthCredentials,
  AuthSession,
  AuthStatus,
  AuthUser,
  NewProfile,
} from '../../types';

interface AuthContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  user: AuthUser | null;
  isConfigured: boolean;
  isAuthenticated: boolean;
  isGuest: boolean;
  isLoading: boolean;
  signIn: (credentials: AuthCredentials) => Promise<void>;
  /** Emails a 6-digit code. Give a profile to make a new account. */
  sendCode: (email: string, profile?: NewProfile) => Promise<void>;
  verifyCode: (email: string, code: string, profile?: NewProfile) => Promise<void>;
  saveAge: (age: AgeAnswer) => Promise<void>;
  continueAsGuest: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const isGuestRef = useRef(false);
  const isConfigured = isSupabaseConfigured();

  const enterGuestMode = useCallback(async () => {
    isGuestRef.current = true;
    setIsGuest(true);
    setUser(GUEST_USER);
    setSession(createGuestSession());
    setStatus('authenticated');
    await writeGuestFlag(true);
  }, []);

  const clearGuestMode = useCallback(async () => {
    isGuestRef.current = false;
    setIsGuest(false);
    await writeGuestFlag(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    async function bootstrap() {
      const guestEnabled = await readGuestFlag();
      if (!isMounted) {
        return;
      }

      if (guestEnabled) {
        isGuestRef.current = true;
        setIsGuest(true);
        setUser(GUEST_USER);
        setSession(createGuestSession());
        setStatus('authenticated');
        return;
      }

      if (!isConfigured) {
        setStatus('unauthenticated');
        return;
      }

      try {
        const current = await getSession();
        if (!isMounted) {
          return;
        }

        setSession(current.session);
        setUser(current.user);
        setStatus(current.session ? 'authenticated' : 'unauthenticated');

        unsubscribe = onAuthStateChange(
          ({ session: nextSession, user: nextUser }) => {
            // Guest demo sessions are local — ignore Supabase auth noise.
            if (isGuestRef.current) {
              return;
            }
            setSession(nextSession);
            setUser(nextUser);
            setStatus(nextSession ? 'authenticated' : 'unauthenticated');
          },
        );
      } catch {
        if (isMounted) {
          setSession(null);
          setUser(null);
          setStatus('unauthenticated');
        }
      }
    }

    void bootstrap();

    return () => {
      isMounted = false;
      unsubscribe?.();
    };
  }, [isConfigured]);

  const signIn = useCallback(
    async (credentials: AuthCredentials) => {
      await clearGuestMode();

      // Sample @my-gi.demo people work offline. Every real email goes to the
      // live sign-in; it never falls back to sample data.
      const demo = findDemoAccount(credentials.email, credentials.password);
      if (demo) {
        setUser(demo.user);
        setSession(createDemoSession(demo.user.id));
        setStatus('authenticated');
        return;
      }

      if (!isConfigured) {
        throw new Error(
          'This version of My Gi can’t reach the server. Please update the app and try again.',
        );
      }

      const result = await signInWithEmail(credentials);
      setSession(result.session);
      setUser(result.user);
      setStatus('authenticated');
    },
    [clearGuestMode, isConfigured],
  );

  const sendCode = useCallback(
    async (email: string, profile?: NewProfile) => {
      if (!isConfigured) {
        throw new Error('This version of My Gi can’t reach the server. Please update the app.');
      }
      await sendCodeRequest(email, profile);
    },
    [isConfigured],
  );

  const verifyCode = useCallback(
    async (email: string, code: string, profile?: NewProfile) => {
      await clearGuestMode();
      const result = await verifyCodeRequest(email, code, profile);
      setSession(result.session);
      setUser(result.user);
      setStatus('authenticated');
    },
    [clearGuestMode],
  );

  const saveAge = useCallback(async (age: AgeAnswer) => {
    const next = await saveAgeAnswer(age);
    if (next) {
      setUser(next);
    }
  }, []);

  const continueAsGuest = useCallback(async () => {
    await enterGuestMode();
  }, [enterGuestMode]);

  const signOut = useCallback(async () => {
    const wasGuest = isGuestRef.current;
    await clearGuestMode();

    if (!wasGuest && isConfigured) {
      try {
        await signOutRequest();
      } catch {
        // Local sign-out still proceeds if remote logout fails.
      }
    }

    setSession(null);
    setUser(null);
    setStatus('unauthenticated');
  }, [clearGuestMode, isConfigured]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      user,
      isConfigured,
      isAuthenticated: status === 'authenticated',
      isGuest,
      isLoading: status === 'loading',
      signIn,
      sendCode,
      verifyCode,
      saveAge,
      continueAsGuest,
      signOut,
    }),
    [
      continueAsGuest,
      isConfigured,
      isGuest,
      saveAge,
      session,
      signIn,
      signOut,
      sendCode,
      verifyCode,
      status,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return context;
}
