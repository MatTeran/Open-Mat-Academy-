import { getSupabaseClient } from '@openmat/shared';

export type PersonKind = 'member' | 'family';

export interface KioskClass {
  id: string;
  title: string;
  instructor_name: string | null;
  starts_at: string;
  ends_at: string;
  token: string;
}

export interface KioskClasses {
  academy_name: string | null;
  classes: KioskClass[];
  next: { title: string; starts_at: string; opens_at: string } | null;
}

export interface KioskName {
  kind: PersonKind;
  id: string;
  name: string;
  /** Only set when two people share the same short name. */
  note?: string | null;
}

/** Someone booked into a class that's open for check-in, or already here. */
export interface KioskPerson extends KioskName {
  class_id: string;
  here: boolean;
}

export type KioskResult =
  | { status: 'no_match' | 'no_class' }
  | { status: 'pick_class'; classes: Pick<KioskClass, 'id' | 'title' | 'starts_at' | 'instructor_name'>[] }
  | {
      status: 'checked_in';
      names: string[];
      already: boolean;
      undo: string[];
      /** The rest of the family, if they're not here yet. */
      more: KioskName[];
    };

/** Everything the check-in screen needs. The sample gym has its own version. */
export interface KioskApi {
  classes: () => Promise<KioskClasses>;
  people: () => Promise<KioskPerson[]>;
  find: (query: string) => Promise<KioskName[]>;
  tap: (person: { kind: PersonKind; id: string; classId?: string }) => Promise<KioskResult>;
  undo: (ids: string[]) => Promise<void>;
}

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Not connected to your gym.');
  }
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    if (/failed to fetch|network|timed out/i.test(error.message)) {
      throw new Error('No connection. Check the Wi-Fi and try again.');
    }
    // Messages written for people come back as P0001.
    throw new Error(error.code === 'P0001' ? error.message : 'That didn’t work. Please try again.');
  }
  return data as T;
}

export function liveKiosk(academyId: string): KioskApi {
  return {
    classes: () => call('kiosk_classes', { p_academy_id: academyId }),
    people: () => call('kiosk_roster', { p_academy_id: academyId }),
    find: (query) => call('kiosk_find_names', { p_academy_id: academyId, p_query: query }),
    tap: ({ kind, id, classId }) =>
      call('kiosk_tap', { p_academy_id: academyId, p_kind: kind, p_id: id, p_class_id: classId ?? null }),
    undo: (ids) => call('kiosk_undo', { p_academy_id: academyId, p_ids: ids }),
  };
}

export const fetchCoachPin = async (academyId: string): Promise<string | null> =>
  (await call<{ coach_pin: string | null }>('kiosk_settings', { p_academy_id: academyId })).coach_pin;

export const saveCoachPin = (academyId: string, coachPin: string): Promise<unknown> =>
  call('set_kiosk_settings', { p_academy_id: academyId, p_name_needs_pin: false, p_coach_pin: coachPin });
