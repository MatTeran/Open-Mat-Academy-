import AsyncStorage from '@react-native-async-storage/async-storage';

import { COACH_WEB_URL } from '../lib/constants';
import { getSupabaseClient } from './supabase/client';

const FAILED = 'We couldn’t delete your account just now. Nothing was deleted. Check your connection and try again.';

export interface DeleteAccountInfo {
  /** My Gi staff can't remove themselves by accident. */
  my_gi_admin: boolean;
  /** Gyms that would be left without an owner. */
  gyms: { id: string; name: string }[];
}

export async function deleteAccountInfo(): Promise<DeleteAccountInfo> {
  const { data, error } = (await getSupabaseClient()?.rpc('delete_account_info')) ?? { data: null, error: true };
  if (error || !data) {
    throw new Error('We couldn’t reach My Gi. Check your connection and try again.');
  }
  return data as DeleteAccountInfo;
}

/** Deletes the account, then clears what this phone saved about it. */
export async function deleteAccount(): Promise<void> {
  const session = await getSupabaseClient()?.auth.getSession();
  const token = session?.data.session?.access_token;
  if (!token) {
    throw new Error('Sign in again, then try once more.');
  }
  let response: Response;
  let data: { message?: unknown };
  try {
    response = await fetch(`${COACH_WEB_URL}/api/delete-account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}',
    });
    data = (await response.json()) as { message?: unknown };
  } catch {
    throw new Error('We lost the connection. Check your internet, then try again.');
  }
  if (!response.ok) {
    throw new Error(typeof data.message === 'string' ? data.message : FAILED);
  }
  try {
    const keys = await AsyncStorage.getAllKeys();
    // Light or dark mode stays. Sign-in is cleared by signing out.
    await AsyncStorage.multiRemove(
      keys.filter((key) => !key.startsWith('sb-') && key !== '@open-mat/appearance-preference'),
    );
  } catch {
    // The account is gone either way.
  }
}
