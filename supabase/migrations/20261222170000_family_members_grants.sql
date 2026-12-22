-- The live database doesn't hand new tables to signed-in users automatically,
-- so family_members needs explicit grants. Without them, any read of
-- attendance fails (one of its row rules looks at family_members), which
-- breaks rosters, reservations and Coach Web check-in. Row-level security
-- still decides which rows each person can see or change.
grant select, insert, update, delete on public.family_members to authenticated;
revoke all on public.family_members from anon;
