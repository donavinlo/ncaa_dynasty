-- Weather during the game. The choices live in the app (web/src/domain/data.ts WEATHER), so the list
-- can change without a migration; null = not recorded.
alter table public.game add column weather text;
