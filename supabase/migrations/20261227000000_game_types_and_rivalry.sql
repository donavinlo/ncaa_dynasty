-- Playoff rounds as their own game types, and a rivalry flag on games.

-- 'playoff' becomes one value per round. Existing 'playoff' games (demo data only) become first round.
alter table public.game drop constraint game_game_type_check;
update public.game set game_type = 'playoff_first_round' where game_type = 'playoff';
alter table public.game add constraint game_game_type_check check (game_type in (
    'regular', 'conference_championship', 'bowl',
    'playoff_first_round', 'playoff_quarterfinal', 'playoff_semifinal', 'national_championship'
));

alter table public.game add column is_rivalry_game boolean not null default false;
