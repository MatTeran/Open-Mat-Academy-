'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { FrontDeskState } from '@/lib/front-desk';

function clock(iso: string, withPeriod = true): string {
  const text = new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
  return withPeriod ? text : text.replace(/\s?[AP]M$/i, '');
}

export function FrontDesk({ academyName }: { academyName: string }) {
  const [state, setState] = useState<FrontDeskState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/front-desk', { cache: 'no-store' });
      const body = (await res.json()) as FrontDeskState & { error?: string };
      if (!res.ok) {
        setError(body.error ?? 'Could not load check-in.');
        if (res.status === 401) {
          window.location.href = '/login';
        }
        return;
      }
      setError(null);
      setState(body);
      setSecondsLeft(body.secondsLeft);
    } catch {
      setError('No connection. Retrying…');
    }
  }, []);

  // Reload when the code changes, and every 5 seconds for new arrivals.
  useEffect(() => {
    void load();
    const poll = setInterval(() => void load(), 5000);
    return () => clearInterval(poll);
  }, [load]);

  useEffect(() => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => {
      if (secondsLeft <= 1) {
        void load();
      } else {
        setSecondsLeft((value) => value - 1);
      }
    }, 1000);
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    };
  }, [load, secondsLeft]);

  // Stop the laptop or tablet from going to sleep while the code is up.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let active = true;
    const keepAwake = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (active) lock = next;
        else void next.release();
      } catch {
        // Not allowed on this device (for example, low battery): normal sleep settings apply.
      }
    };
    void keepAwake();
    document.addEventListener('visibilitychange', keepAwake);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', keepAwake);
      void lock?.release();
    };
  }, []);

  const goFullScreen = () => {
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  const cls = state?.class ?? null;

  return (
    <div className="flex min-h-screen flex-col bg-ink text-white">
      <div className="flex items-center justify-between px-8 pt-6 text-sm text-mute">
        <Link href="/check-in" className="rounded-lg border border-line px-3 py-2 hover:text-white">
          ← Back to Check-In
        </Link>
        <button
          type="button"
          onClick={goFullScreen}
          className="rounded-lg border border-line px-3 py-2 hover:text-white"
        >
          Full screen
        </button>
      </div>

      <main className="grid flex-1 items-center gap-10 px-8 pb-10 pt-4 lg:grid-cols-[1fr_auto] lg:px-16">
        <section>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-mute">
            {state?.academyName ?? academyName}
          </p>
          {cls ? (
            <>
              <h1 className="mt-3 font-display text-5xl tracking-tight lg:text-6xl">{cls.title}</h1>
              <p className="mt-3 text-2xl text-mute">
                {clock(cls.startsAt, false)} – {clock(cls.endsAt)}
                {cls.instructorName ? ` · ${cls.instructorName}` : ''}
              </p>
              {state?.open ? (
                <>
                  <p className="mt-10 font-display text-7xl">{state.checkedIn}</p>
                  <p className="text-xl text-mute">
                    checked in
                    {state.reserved > 0 ? ` · ${state.reserved} more reserved` : ''}
                  </p>
                  {state.arrivals.length > 0 ? (
                    <div className="mt-10">
                      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-mute">Just arrived</p>
                      <ul className="mt-3 space-y-2 text-2xl">
                        {state.arrivals.map((item) => (
                          <li key={`${item.name}-${item.at}`}>
                            {item.name} <span className="text-mute">· {clock(item.at, false)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="mt-10 text-2xl text-mute">
                  Check-in opens at {clock(cls.opensAt)}. This screen will switch on by itself.
                </p>
              )}
            </>
          ) : (
            <>
              <h1 className="mt-3 font-display text-5xl tracking-tight">No more classes today</h1>
              <p className="mt-3 text-2xl text-mute">This screen picks up the next class on its own.</p>
            </>
          )}
          {error ? <p className="mt-8 text-lg text-red-400">{error}</p> : null}
        </section>

        {state?.open && state.qrSvg ? (
          <section className="mx-auto w-full max-w-md text-center">
            <div
              className="rounded-3xl bg-white p-6 [&>svg]:h-auto [&>svg]:w-full"
              role="img"
              aria-label="Check-in QR code"
              dangerouslySetInnerHTML={{ __html: state.qrSvg }}
            />
            <p className="mt-6 text-2xl font-semibold">Scan with your phone camera</p>
            <p className="mt-2 text-lg text-mute">Opens My Gi and checks you in</p>
          </section>
        ) : null}
      </main>
    </div>
  );
}
