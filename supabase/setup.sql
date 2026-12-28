create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users (id) on delete cascade,
  player_name varchar(16) not null check (char_length(btrim(player_name)) between 1 and 16),
  mode text not null check (mode in ('jump', 'road', 'mountain')),
  distance integer not null check (distance > 0),
  coins integer not null default 0 check (coins >= 0),
  difficulty text not null check (difficulty in ('FÁCIL', 'NORMAL', 'DIFÍCIL')),
  created_at timestamptz not null default now()
);

create index if not exists scores_leaderboard_idx
  on public.scores (distance desc, created_at asc);

grant usage on schema public to anon, authenticated;

alter table public.scores enable row level security;

revoke all on table public.scores from anon, authenticated;
grant select on table public.scores to anon, authenticated;
grant insert on table public.scores to authenticated;

drop policy if exists "Scores are public to read" on public.scores;
create policy "Scores are public to read"
  on public.scores
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Players can submit their own scores" on public.scores;
create policy "Players can submit their own scores"
  on public.scores
  for insert
  to authenticated
  with check ((select auth.uid()) = player_id);
grant update (player_name) on table public.scores to authenticated;

drop policy if exists "Players can update their own player_name" on public.scores;
create policy "Players can update their own player_name"
  on public.scores
  for update
  to authenticated
  using ((select auth.uid()) = player_id)
  with check ((select auth.uid()) = player_id);
