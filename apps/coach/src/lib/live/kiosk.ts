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
  note: string | null;
}

export interface KioskRequest {
  pin?: string;
  kind?: PersonKind;
  id?: string;
  people?: string[];
  classId?: string;
}

export interface KioskFamilyPerson {
  id: string;
  name: string;
  is_parent: boolean;
}

export type KioskResult =
  | { status: 'no_match' | 'need_pin' | 'no_class' }
  | { status: 'family'; people: KioskFamilyPerson[] }
  | { status: 'pick_class'; classes: Pick<KioskClass, 'id' | 'title' | 'starts_at' | 'instructor_name'>[] }
  | {
      status: 'checked_in';
      names: string[];
      already: boolean;
      undo: string[];
      class_title: string;
      starts_at: string;
      classes_this_month: number | null;
    };

export interface KioskSettings {
  name_needs_pin: boolean;
  coach_pin: string | null;
}

export interface CheckInPin {
  kind: PersonKind;
  id: string;
  name: string;
  pin: string;
}

/** Everything the check-in screen needs. The sample gym has its own version. */
export interface KioskApi {
  classes: () => Promise<KioskClasses>;
  find: (query: string) => Promise<KioskName[]>;
  checkIn: (request: KioskRequest) => Promise<KioskResult>;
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
    find: (query) => call('kiosk_find_names', { p_academy_id: academyId, p_query: query }),
    checkIn: (request) =>
      call('kiosk_check_in', {
        p_academy_id: academyId,
        p_pin: request.pin ?? null,
        p_kind: request.kind ?? null,
        p_id: request.id ?? null,
        p_people: request.people ?? null,
        p_class_id: request.classId ?? null,
      }),
    undo: (ids) => call('kiosk_undo', { p_academy_id: academyId, p_ids: ids }),
  };
}

export const fetchKioskSettings = (academyId: string): Promise<KioskSettings> =>
  call('kiosk_settings', { p_academy_id: academyId });

export const saveKioskSettings = (academyId: string, next: { nameNeedsPin: boolean; coachPin: string }): Promise<KioskSettings> =>
  call('set_kiosk_settings', { p_academy_id: academyId, p_name_needs_pin: next.nameNeedsPin, p_coach_pin: next.coachPin });

export const fetchStudentPins = (academyId: string, userId: string): Promise<CheckInPin[]> =>
  call('coach_checkin_pins', { p_academy_id: academyId, p_user_id: userId });

export const newStudentPin = (academyId: string, person: Pick<CheckInPin, 'kind' | 'id'>): Promise<string> =>
  call('coach_new_checkin_pin', { p_academy_id: academyId, p_kind: person.kind, p_id: person.id });
