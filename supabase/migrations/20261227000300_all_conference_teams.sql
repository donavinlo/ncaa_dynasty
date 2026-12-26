-- All-Conference teams get the same levels as All-American (1st, 2nd, 3rd, freshman). They live in the
-- all_american table, which holds every postseason team selection. The old single 'conference' level becomes 1st team.
alter table public.all_american drop constraint all_american_team_level_check;
update public.all_american set team_level = 'conference_first' where team_level = 'conference';
alter table public.all_american add constraint all_american_team_level_check check (team_level in (
    'first', 'second', 'third', 'freshman',
    'conference_first', 'conference_second', 'conference_third', 'conference_freshman'
));
