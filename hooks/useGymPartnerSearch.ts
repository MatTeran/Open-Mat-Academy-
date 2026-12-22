import { useEffect, useState } from 'react';

import { normalizeBelt, searchDemoGymMates, type GymMate } from '../lib/data/gymMates';
import { useMembership } from '../lib/providers/MembershipProvider';
import { searchGymPartners } from '../services/supabase/trainingPartners';

interface GymPartnerSearchState {
  results: GymMate[];
  loading: boolean;
  error: string | null;
  /** True when suggestions come from the demo gym (no live academy). */
  demo: boolean;
}

/**
 * Suggest gym-mates from the member's current gym while they type a partner
 * name. Live accounts ask the academy (name, photo, belt only); demo and
 * guest mode use the demo gym. Nothing is searched until a letter is typed.
 */
export function useGymPartnerSearch(query: string, enabled = true): GymPartnerSearchState {
  const { liveAcademyId } = useMembership();
  const [results, setResults] = useState<GymMate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = query.trim();

  useEffect(() => {
    if (!enabled || trimmed.length === 0) {
      setResults([]);
      setLoading(false);
      setError(null);
      return;
    }
    if (!liveAcademyId) {
      setResults(searchDemoGymMates(trimmed));
      setLoading(false);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      searchGymPartners(liveAcademyId, trimmed)
        .then((rows) => {
          if (!active) {
            return;
          }
          setResults(
            rows.map((row) => ({
              userId: row.user_id,
              name: row.display_name,
              avatarUrl: row.avatar_url,
              belt: normalizeBelt(row.belt),
              stripes: row.stripes ?? 0,
            })),
          );
          setError(null);
        })
        .catch((err: unknown) => {
          if (!active) {
            return;
          }
          setResults([]);
          setError(err instanceof Error ? err.message : 'Could not search your gym.');
        })
        .finally(() => {
          if (active) {
            setLoading(false);
          }
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [enabled, liveAcademyId, trimmed]);

  return { results, loading, error, demo: !liveAcademyId };
}
