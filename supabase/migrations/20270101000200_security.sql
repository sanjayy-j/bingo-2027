-- Row Level Security. Signed-in players may read what their groups allow.
-- All direct writes are refused; changes go through checked functions.

create function private.is_member(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group and user_id = (select auth.uid())
  );
$$;

create function private.shares_group(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.group_members mine
    join public.group_members theirs using (group_id)
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user
  );
$$;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.cards enable row level security;
alter table public.goals enable row level security;
alter table public.edit_requests enable row level security;
alter table public.edit_votes enable row level security;

revoke all on public.profiles, public.groups, public.group_members, public.cards,
  public.goals, public.edit_requests, public.edit_votes from public, anon, authenticated;
grant select on public.profiles, public.groups, public.group_members, public.cards,
  public.goals to authenticated;

create policy "Read own profile and group members" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.shares_group(id));

create policy "Read own groups" on public.groups
  for select to authenticated using (private.is_member(id));

create policy "Read members of own groups" on public.group_members
  for select to authenticated using (private.is_member(group_id));

create policy "Read card status in own groups" on public.cards
  for select to authenticated using (private.is_member(group_id));

-- Rows cannot hide a single column, so friends read goals only through
-- functions that leave out the text of private goals.
create policy "Read own goals" on public.goals
  for select to authenticated using (
    exists (
      select 1 from public.cards c
      where c.id = card_id and c.user_id = (select auth.uid())
    )
  );

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
