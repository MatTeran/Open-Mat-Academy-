export type WorkoutClassType =
  | 'fundamentals'
  | 'advanced'
  | 'competition'
  | 'open_mat'
  | 'private_lesson'
  | 'strength_training'
  | 'cardio';

export type TrainingIntensity =
  | 'easy'
  | 'moderate'
  | 'hard'
  | 'competition_pace';

export type WorkoutMood = 'great' | 'good' | 'average' | 'exhausted';

export type TechniqueCategory =
  | 'submission'
  | 'sweep'
  | 'takedown'
  | 'escape'
  | 'position'
  | 'guard_pass'
  | 'other';

export type TechniqueId =
  | 'armbar'
  | 'triangle'
  | 'kimura'
  | 'rear_naked_choke'
  | 'guillotine'
  | 'ankle_lock'
  | 'sweep'
  | 'hip_bump_sweep'
  | 'scissor_sweep'
  | 'guard_pass'
  | 'mount'
  | 'back_control'
  | 'closed_guard'
  | 'side_control'
  | 'side_control_escape'
  | 'single_leg'
  | 'double_leg'
  | 'hip_escape';

export type GiType = 'gi' | 'no_gi';

export type IntensityBand = 'Light' | 'Moderate' | 'Hard' | 'Competition';

/** Optional per-technique result tag. Missing means "not marked". */
export type TechniqueOutcome = 'drilled' | 'tried' | 'hit';

export type PartnerBelt =
  | 'white'
  | 'grey'
  | 'yellow'
  | 'orange'
  | 'green'
  | 'blue'
  | 'purple'
  | 'brown'
  | 'black';

/**
 * A logged partner name linked to a real gym-mate on My Gi.
 * Only public profile bits are kept (no email, nothing from their logs).
 */
export interface PartnerLink {
  /** The partner name exactly as it appears in `partners`. */
  name: string;
  userId: string;
  belt?: PartnerBelt | null;
  stripes?: number | null;
  avatarUrl?: string | null;
}

export interface Workout {
  id: string;
  date: string; // ISO date
  className: string;
  classType: WorkoutClassType;
  instructor: string;
  durationMinutes: number;
  rounds: number;
  giType: GiType;
  /** Categorical intensity kept for labels / legacy display. */
  intensity: TrainingIntensity;
  /**
   * Optional 1–10 intensity score.
   * Null/undefined means the session is excluded from intensity averages.
   */
  intensityScore?: number | null;
  partners: string[];
  /** Optional links from partner names to real gym-mates. Older logs have none. */
  partnerLinks?: PartnerLink[];
  techniques: TechniqueId[];
  /** Optional "Drilled / Tried / Hit it" tags. Skipping them changes nothing. */
  techniqueOutcomes?: Partial<Record<TechniqueId, TechniqueOutcome>>;
  favoriteTechnique: TechniqueId | null;
  notes: string;
  rating: number; // 1-5
  mood: WorkoutMood;
  photoPlaceholder: boolean;
}

export type WorkoutDraft = Omit<Workout, 'id'>;
