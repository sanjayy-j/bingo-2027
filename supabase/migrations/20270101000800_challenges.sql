-- A player can question a friend's finished goal. It keeps counting unless more
-- than half of the other players reject it.

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  challenger_id uuid not null references public.profiles (id) on delete cascade,
  -- Which time the goal was done, so one answer settles it for good.
  completed_at timestamptz not null,
  reason text not null check (char_length(reason) between 1 and 300),
  status text not null default 'open'
    check (status in ('open', 'accepted', 'rejected', 'withdrawn')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index one_open_challenge_per_goal on public.challenges (goal_id) where status = 'open';
create index challenges_challenger_idx on public.challenges (challenger_id);

create table public.challenge_votes (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  accept boolean not null,
  created_at timestamptz not null default now(),
  primary key (challenge_id, voter_id)
);
create index challenge_votes_voter_idx on public.challenge_votes (voter_id);

-- Read and written only through the functions below.
alter table public.challenges enable row level security;
alter table public.challenge_votes enable row level security;
revoke all on public.challenges, public.challenge_votes from public, anon, authenticated;

-- Makes a goal count as not done. Everything about that completion goes with it.
create function private.reopen_goal(p_goal uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.goals set completed_at = null, note = null, photo_path = null where id = p_goal;
  update public.challenges set status = 'withdrawn', resolved_at = now()
    where goal_id = p_goal and status = 'open';
end;
$$;

-- Ends a challenge as soon as the remaining votes cannot change the result.
create function private.settle_challenge(p_challenge uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ch public.challenges;
  voters integer;
  accepts integer;
  rejects integer;
begin
  select * into ch from public.challenges where id = p_challenge;
  select count(*), count(*) filter (where v.accept), count(*) filter (where not v.accept)
    into voters, accepts, rejects
  from public.goals go
  join public.cards c on c.id = go.card_id
  join public.group_members m on m.group_id = c.group_id and m.user_id <> c.user_id
  left join public.challenge_votes v on v.challenge_id = ch.id and v.voter_id = m.user_id
  where go.id = ch.goal_id;
  if rejects * 2 > voters then
    update public.challenges set status = 'rejected', resolved_at = now() where id = ch.id;
    perform private.reopen_goal(ch.goal_id);
  elsif accepts * 2 >= voters then
    update public.challenges set status = 'accepted', resolved_at = now() where id = ch.id;
  end if;
end;
$$;

create function public.challenge_goal(p_goal uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  clean_reason text := nullif(btrim(p_reason, E' \t\r\n'), '');
  go public.goals;
  c public.cards;
  new_id uuid;
begin
  select * into go from public.goals where id = p_goal for update;
  select * into c from public.cards where id = go.card_id;
  if c.id is null or not private.is_member(c.group_id) then
    raise exception 'This goal does not exist, or you are not in its group.' using errcode = '42501';
  end if;
  perform private.require_active_group(c.group_id);
  if c.user_id = me then
    raise exception 'You cannot challenge your own goal. Undo it instead.';
  end if;
  if go.completed_at is null then
    raise exception 'This goal is not marked as done.';
  end if;
  if clean_reason is null or char_length(clean_reason) > 300 then
    raise exception 'Write a reason of up to 300 characters.';
  end if;
  if exists (
    select 1 from public.challenges
    where goal_id = go.id and completed_at = go.completed_at and status = 'accepted'
  ) then
    raise exception 'Your group has already accepted this goal.';
  end if;
  insert into public.challenges (goal_id, challenger_id, completed_at, reason)
    values (go.id, me, go.completed_at, clean_reason)
    on conflict (goal_id) where status = 'open' do nothing
    returning id into new_id;
  if new_id is null then
    raise exception 'This goal has already been challenged.';
  end if;
  insert into public.challenge_votes (challenge_id, voter_id, accept) values (new_id, me, false);
  perform private.settle_challenge(new_id);
end;
$$;

-- Locks the goal before the challenge, in the same order as the other functions.
create function private.open_challenge(p_challenge uuid) returns public.challenges
language plpgsql security definer set search_path = '' as $$
declare
  ch public.challenges;
  c public.cards;
begin
  perform private.require_user();
  perform 1 from public.goals
    where id = (select goal_id from public.challenges where id = p_challenge) for update;
  select * into ch from public.challenges where id = p_challenge for update;
  select cards.* into c from public.cards
    join public.goals on goals.card_id = cards.id where goals.id = ch.goal_id;
  if c.id is null or not private.is_member(c.group_id) then
    raise exception 'This challenge does not exist, or you are not in its group.' using errcode = '42501';
  end if;
  perform private.require_active_group(c.group_id);
  if ch.status <> 'open' then
    raise exception 'This challenge has already been settled.';
  end if;
  return ch;
end;
$$;

create function public.vote_on_challenge(p_challenge uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ch public.challenges := private.open_challenge(p_challenge);
begin
  if exists (
    select 1 from public.goals go join public.cards c on c.id = go.card_id
    where go.id = ch.goal_id and c.user_id = auth.uid()
  ) then
    raise exception 'You cannot vote on your own goal.';
  end if;
  if p_accept is null then
    raise exception 'Choose accept or reject.';
  end if;
  insert into public.challenge_votes (challenge_id, voter_id, accept)
    values (ch.id, auth.uid(), p_accept)
    on conflict (challenge_id, voter_id) do update set accept = excluded.accept;
  perform private.settle_challenge(ch.id);
end;
$$;

create function public.withdraw_challenge(p_challenge uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ch public.challenges := private.open_challenge(p_challenge);
begin
  if ch.challenger_id <> auth.uid() then
    raise exception 'Only the person who made the challenge can withdraw it.';
  end if;
  update public.challenges set status = 'withdrawn', resolved_at = now() where id = ch.id;
end;
$$;

create or replace function public.undo_goal(p_goal uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  go public.goals := private.own_goal(p_goal);
begin
  if go.completed_at is null then
    raise exception 'This goal is not marked as done.';
  end if;
  perform private.reopen_goal(go.id);
end;
$$;

-- Withdrawn challenges are left out. The note and photo belong to the completion
-- that was challenged, so they are missing once it no longer counts.
create function public.group_challenges(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', ch.id,
      'status', ch.status,
      'reason', ch.reason,
      'createdAt', ch.created_at,
      'challengerName', challenger.display_name,
      'isChallenger', ch.challenger_id = auth.uid(),
      'playerId', c.user_id,
      'playerName', p.display_name,
      'isMyGoal', c.user_id = auth.uid(),
      'difficulty', go.difficulty,
      'isPrivate', go.is_private,
      'text', case when shown then go.text end,
      'note', case when shown and same then go.note end,
      'photo', case when shown and same then go.photo_path end,
      'accepts', (select count(*) from public.challenge_votes v where v.challenge_id = ch.id and v.accept),
      'rejects', (select count(*) from public.challenge_votes v where v.challenge_id = ch.id and not v.accept),
      'voters', (select count(*) from public.group_members m
                 where m.group_id = g.id and m.user_id <> c.user_id),
      'myVote', (select v.accept from public.challenge_votes v
                 where v.challenge_id = ch.id and v.voter_id = auth.uid())
    ) order by (ch.status = 'open') desc, ch.created_at desc)
    from public.challenges ch
    join public.goals go on go.id = ch.goal_id
    join public.cards c on c.id = go.card_id
    join public.profiles p on p.id = c.user_id
    join public.profiles challenger on challenger.id = ch.challenger_id
    cross join lateral (
      select not go.is_private or c.user_id = auth.uid() as shown,
        go.completed_at is not distinct from ch.completed_at as same
    ) s
    where c.group_id = g.id and ch.status <> 'withdrawn'
  ), '[]'::jsonb);
end;
$$;

-- As before, with the state of a challenge on each goal.
create or replace function public.player_card(p_group uuid, p_player uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
  player uuid := coalesce(p_player, auth.uid());
  mine boolean := player = auth.uid();
  c public.cards;
begin
  if not exists (
    select 1 from public.group_members where group_id = g.id and user_id = player
  ) then
    raise exception 'This player is not in your group.' using errcode = '42501';
  end if;
  select * into c from public.cards where group_id = g.id and user_id = player;
  return jsonb_build_object(
    'groupName', g.name,
    'playerName', (select display_name from public.profiles where id = player),
    'isMine', mine,
    'status', coalesce(c.status, 'none'),
    'isOver', now() > g.ends_at,
    'goals', case when c.status = 'locked' then (
      select jsonb_agg(jsonb_build_object(
        'id', go.id,
        'position', go.position,
        'difficulty', go.difficulty,
        'isPrivate', go.is_private,
        'completedAt', go.completed_at,
        'text', case when mine or not go.is_private then go.text end,
        'target', case when mine or not go.is_private then go.target end,
        'progress', case when mine or not go.is_private then go.progress else 0 end,
        'note', case when mine or not go.is_private then go.note end,
        'photo', case when mine or not go.is_private then go.photo_path end,
        'hasPendingEdit', exists (
          select 1 from public.edit_requests r
          where r.goal_id = go.id and r.status = 'pending'
        ),
        'challenge', (
          select ch.status from public.challenges ch
          where ch.goal_id = go.id and ch.completed_at = go.completed_at
            and ch.status in ('open', 'accepted')
        )
      ) order by go.position)
      from public.goals go where go.card_id = c.id
    ) else '[]'::jsonb end,
    'lines', case when c.status = 'locked' then (
      select jsonb_agg(jsonb_build_object('squares', squares, 'done', done) order by line)
      from private.card_lines(c.id)
    ) else '[]'::jsonb end
  );
end;
$$;

revoke all on function
  private.reopen_goal(uuid), private.settle_challenge(uuid), private.open_challenge(uuid)
  from public, anon, authenticated;
revoke all on function
  public.challenge_goal(uuid, text), public.vote_on_challenge(uuid, boolean),
  public.withdraw_challenge(uuid), public.group_challenges(uuid)
  from public, anon;
grant execute on function
  public.challenge_goal(uuid, text), public.vote_on_challenge(uuid, boolean),
  public.withdraw_challenge(uuid), public.group_challenges(uuid)
  to authenticated;
