import AsyncStorage from '@react-native-async-storage/async-storage';

import { COACH_WEB_URL } from '../lib/constants';

/** A teen waiting for their parent's yes. Kept so they can close the app and come back. */
export interface ParentRequest {
  email: string;
  secret: string;
}

export type ParentStatus = 'waiting' | 'approved' | 'expired';

const KEY = '@my-gi/parent-request';
const OFFLINE = 'We couldn’t reach My Gi. Check your connection and try again.';

async function post(path: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  let response: Response;
  let data: Record<string, unknown>;
  try {
    response = await fetch(`${COACH_WEB_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    throw new Error(OFFLINE);
  }
  if (!response.ok) {
    throw new Error(typeof data.message === 'string' ? data.message : OFFLINE);
  }
  return data;
}

/** Emails the parent a link and remembers the request on this phone. */
export async function askParent(email: string): Promise<ParentRequest> {
  const address = email.trim().toLowerCase();
  const { secret } = await post('/api/parent-permission', { email: address });
  if (typeof secret !== 'string') {
    throw new Error(OFFLINE);
  }
  const request = { email: address, secret };
  await AsyncStorage.setItem(KEY, JSON.stringify(request)).catch(() => undefined);
  return request;
}

export async function parentStatus(secret: string): Promise<ParentStatus> {
  const { status } = await post('/api/parent-permission/status', { secret });
  return status === 'approved' || status === 'expired' ? status : 'waiting';
}

export async function savedParentRequest(): Promise<ParentRequest | null> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as Partial<ParentRequest> | null;
    return saved?.email && saved.secret ? { email: saved.email, secret: saved.secret } : null;
  } catch {
    return null;
  }
}

export async function clearParentRequest(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}
