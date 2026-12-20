import { getSupabaseClient } from './client';

export type MembershipStatus = 'active' | 'pending';

export interface AcademyListing {
  academyId: string;
  academyName: string;
  city: string | null;
  state: string | null;
  requiresApproval: boolean;
}

export interface MyMembership {
  academyId: string;
  academyName: string;
  role: string;
  status: MembershipStatus;
}

export interface JoinResult {
  academyId: string;
  academyName: string;
  status: MembershipStatus;
  role: string;
}

export class AcademyServiceError extends Error {
  /** True when the database doesn't have the self-signup functions yet. */
  readonly notDeployed: boolean;

  constructor(message: string, notDeployed = false) {
    super(message);
    this.name = 'AcademyServiceError';
    this.notDeployed = notDeployed;
  }
}

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new AcademyServiceError('Supabase is not configured.');
  }
  return supabase;
}

function toError(error: { code?: string; message: string }): AcademyServiceError {
  // PGRST202: function not found in schema cache; 42883: undefined function.
  const notDeployed = error.code === 'PGRST202' || error.code === '42883';
  return new AcademyServiceError(error.message, notDeployed);
}

type ListingRow = {
  academy_id: string;
  academy_name: string;
  city: string | null;
  state: string | null;
  requires_approval: boolean | null;
};

function mapListing(row: ListingRow): AcademyListing {
  return {
    academyId: row.academy_id,
    academyName: row.academy_name,
    city: row.city,
    state: row.state,
    requiresApproval: Boolean(row.requires_approval),
  };
}

export async function searchAcademies(query: string): Promise<AcademyListing[]> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('search_academies', {
    p_query: query.trim(),
  });
  if (error) {
    throw toError(error);
  }
  return ((data ?? []) as ListingRow[]).map(mapListing);
}

export async function previewAcademyJoin(input: {
  joinCode?: string;
  inviteToken?: string;
}): Promise<AcademyListing | null> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('preview_academy_join', {
    p_join_code: input.joinCode?.trim() || null,
    p_invite_token: input.inviteToken?.trim() || null,
  });
  if (error) {
    throw toError(error);
  }
  const rows = (data ?? []) as ListingRow[];
  return rows.length > 0 ? mapListing(rows[0]) : null;
}

export async function joinAcademy(input: {
  academyId?: string;
  joinCode?: string;
  inviteToken?: string;
}): Promise<JoinResult> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('join_academy', {
    p_academy_id: input.academyId ?? null,
    p_join_code: input.joinCode?.trim() || null,
    p_invite_token: input.inviteToken?.trim() || null,
  });
  if (error) {
    throw toError(error);
  }
  const row = ((data ?? []) as Array<{
    academy_id: string;
    academy_name: string;
    membership_status: MembershipStatus;
    role: string;
  }>)[0];
  if (!row) {
    throw new AcademyServiceError('We could not join that academy. Try again.');
  }
  return {
    academyId: row.academy_id,
    academyName: row.academy_name,
    status: row.membership_status,
    role: row.role,
  };
}

export async function fetchMyMemberships(): Promise<MyMembership[]> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('my_academy_memberships');
  if (error) {
    throw toError(error);
  }
  return ((data ?? []) as Array<{
    academy_id: string;
    academy_name: string;
    role: string;
    membership_status: MembershipStatus;
  }>).map((row) => ({
    academyId: row.academy_id,
    academyName: row.academy_name,
    role: row.role,
    status: row.membership_status,
  }));
}
