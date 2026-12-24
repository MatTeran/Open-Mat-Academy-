import AsyncStorage from '@react-native-async-storage/async-storage';

import { getSupabaseClient } from '@openmat/shared';

import { COACH_WEB_URL } from './frontDesk';

export interface OwnedGym {
  id: string;
  name: string;
  students: number;
  /** People who could take over. */
  coaches: { id: string; name: string }[];
}

export interface DeleteAccountInfo {
  my_gi_admin: boolean;
  /** Gyms that would be left without an owner. */
  gyms: OwnedGym[];
}

export const SAMPLE_DELETE_INFO: DeleteAccountInfo = {
  my_gi_admin: false,
  gyms: [{ id: 'sample', name: 'Sample gym', students: 24, coaches: [{ id: 'c1', name: 'Coach Kim' }, { id: 'c2', name: 'Coach Reyes' }] }],
};

export async function deleteAccountInfo(): Promise<DeleteAccountInfo> {
  const { data, error } = (await getSupabaseClient()?.rpc('delete_account_info')) ?? { data: null, error: true };
  if (error || !data) {
    throw new Error('We couldn’t reach My Gi. Check your connection and try again.');
  }
  return data as DeleteAccountInfo;
}

/** `gyms`: for each gym only they own, the new owner's id or "close". */
export async function deleteAccount(gyms: Record<string, string>): Promise<void> {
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
      body: JSON.stringify({ gyms }),
    });
    data = (await response.json()) as { message?: unknown };
  } catch {
    throw new Error('We lost the connection. Check your internet, then try again.');
  }
  if (!response.ok) {
    throw new Error(
      typeof data.message === 'string' ? data.message : 'We couldn’t delete your account just now. Nothing was deleted. Please try again.',
    );
  }
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((key) => !key.startsWith('sb-')));
  } catch {
    // The account is gone either way.
  }
}
