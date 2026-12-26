-- Ratings are snapshotted twice a season: preseason and postseason. Midseason snapshots are no longer used.
delete from public.player_rating where phase = 'midseason';
alter table public.player_rating drop constraint player_rating_phase_check;
alter table public.player_rating add constraint player_rating_phase_check check (phase in ('preseason', 'postseason'));
