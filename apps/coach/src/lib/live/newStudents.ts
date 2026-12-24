import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';

import { getSupabaseClient } from '@openmat/shared';

import { useCoachData } from '../providers/CoachDataProvider';

/** Someone who signed up and is waiting to be let in, with the kids they added. */
export interface NewStudent {
  membership_id: string;
  name: string;
  email: string | null;
  teen: boolean;
  trains: boolean;
  kids: string[];
}

// The sample gym's list, kept while the app is open.
let sample: NewStudent[] = [
  { membership_id: 's1', name: 'Dana Brooks', email: null, teen: false, trains: false, kids: ['Mila', 'Owen'] },
  { membership_id: 's2', name: 'Ava Reyes', email: null, teen: false, trains: true, kids: [] },
  { membership_id: 's3', name: 'Noah Tran', email: null, teen: true, trains: true, kids: [] },
];

/** "With Emma and Leo", "Just them" */
export function aboutStudent(student: NewStudent): string {
  const kids = student.kids;
  const names = kids.length < 2 ? (kids[0] ?? '') : `${kids.slice(0, -1).join(', ')} and ${kids[kids.length - 1]}`;
  if (kids.length > 0) return student.trains ? `With ${names}` : `Parent of ${names}`;
  return student.teen ? 'Teen, parent said yes' : 'Just them';
}

/** Who's waiting at this gym. Looks again whenever the screen opens. */
export function useNewStudents() {
  const { isSample, liveAcademy, refresh } = useCoachData();
  const academyId = liveAcademy?.academyId ?? null;
  const [students, setStudents] = useState<NewStudent[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (isSample) {
      setStudents(sample);
      return;
    }
    const supabase = getSupabaseClient();
    if (!academyId || !supabase) return;
    const { data, error: problem } = await supabase.rpc('list_new_students', { p_academy_id: academyId });
    if (problem) {
      setError('Couldn’t load new students. Check your connection.');
      return;
    }
    setError(null);
    setStudents((data ?? []) as NewStudent[]);
  }, [academyId, isSample]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const again = setInterval(() => void load(), 30_000);
      return () => clearInterval(again);
    }, [load]),
  );

  const review = useCallback(
    async (student: NewStudent, letIn: boolean) => {
      if (isSample) {
        sample = sample.filter((item) => item.membership_id !== student.membership_id);
        setStudents(sample);
        return;
      }
      const supabase = getSupabaseClient();
      if (!supabase) return;
      const { error: problem } = await supabase.rpc('review_academy_member', {
        p_membership_id: student.membership_id,
        p_approve: letIn,
      });
      if (problem) {
        throw new Error('That didn’t save. Check your connection and try again.');
      }
      setStudents((current) => (current ?? []).filter((item) => item.membership_id !== student.membership_id));
      if (letIn) void refresh();
    },
    [isSample, refresh],
  );

  return { students, error, load, review };
}
