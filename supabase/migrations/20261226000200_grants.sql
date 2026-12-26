-- Table privileges for the API roles.
--
-- Newer Supabase projects don't grant the API roles access to new tables automatically.
-- Signed-in users (authenticated) get read/write privileges here, and row-level security
-- still limits them to allowlisted users. Logged-out visitors (anon) get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Tables and sequences added by later migrations get the same privileges.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
