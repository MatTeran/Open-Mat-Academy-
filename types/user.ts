export type BeltRank =
  | 'white'
  | 'blue'
  | 'purple'
  | 'brown'
  | 'black';

/** Kids belts (under 16) sit between white and blue. */
export type KidsBelt = 'grey' | 'yellow' | 'orange' | 'green';
export type FamilyBelt = BeltRank | KidsBelt;

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  belt: BeltRank;
  stripes: 0 | 1 | 2 | 3 | 4;
  academyId: string | null;
  avatarUrl: string | null;
  createdAt: string;
}
