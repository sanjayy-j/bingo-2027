-- A goal can be hidden from chosen groups, and hidden or shown again after locking.
-- "is_private" still hides a goal from everyone. Rows here hide it from one group.

create table public.hidden_goals (
  goal_id uuid not null references public.goals (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  primary key (goal_id, group_id)
);
create index hidden_goals_group_idx on public.hidden_goals (group_id);
alter table public.hidden_goals enable row level security;
revoke all on public.hidden_goals from public, anon, authenticated;

-- Whether friends in this group see only the difficulty of a goal.
create function private.is_hidden(p_goal uuid, p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_private from public.goals where id = p_goal), false)
    or exists (select 1 from public.hidden_goals where goal_id = p_goal and group_id = p_group);
$$;

create function private.hidden_from(p_goal uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(group_id order by group_id), '[]'::jsonb)
  from public.hidden_goals where goal_id = p_goal;
$$;

-- No group may have more than two goals kept from it.
create function private.check_hidden(p_card uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  full_group text;
begin
  if (select count(*) from public.goals where card_id = p_card and is_private) > 2 then
    raise exception 'You can keep up to 2 goals private.';
  end if;
  select g.name into full_group
    from public.group_members m join public.groups g on g.id = m.group_id
    where m.card_id = p_card
      and (select count(*) from public.goals go where go.card_id = p_card and private.is_hidden(go.id, g.id)) > 2
    limit 1;
  if full_group is not null then
    raise exception 'You can hide up to 2 goals from %.', full_group;
  end if;
end;
$$;

-- Sets who can read a goal on a locked card. Its words, difficulty and result stay the same.
create function public.hide_goal(p_goal uuid, p_everyone boolean, p_groups jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  go public.goals := private.own_goal(p_goal);
  everyone boolean := coalesce(p_everyone, false);
  chosen uuid[] := '{}';
begin
  if not everyone and jsonb_typeof(p_groups) = 'array' then
    select coalesce(array_agg(g.id), '{}') into chosen
      from public.groups g where p_groups ? g.id::text;
    if cardinality(chosen) < jsonb_array_length(p_groups) then
      raise exception 'You can only hide a goal from groups that use this card.';
    end if;
  end if;
  if exists (select 1 from unnest(chosen) x where not private.uses_card(x, go.card_id)) then
    raise exception 'You can only hide a goal from groups that use this card.';
  end if;
  -- People who are deciding about a goal keep seeing it until they have decided.
  if exists (select 1 from public.challenges where goal_id = go.id and status = 'open')
    or exists (select 1 from public.edit_requests where goal_id = go.id and status = 'pending') then
    raise exception 'Your group is still deciding about this goal. You can change who sees it after that.';
  end if;
  -- One change at a time for each card, so two at once cannot pass the limit together.
  perform 1 from public.cards where id = go.card_id for update;
  update public.goals set is_private = everyone where id = go.id;
  delete from public.hidden_goals where goal_id = go.id;
  insert into public.hidden_goals (goal_id, group_id) select go.id, x from unnest(chosen) x;
  perform private.check_hidden(go.card_id);
end;
$$;

-- The functions below work as before, but ask whether a goal is hidden in this group. ----

create or replace function public.my_cards() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'status', c.status,
    'goals', (select count(*) from public.goals go where go.card_id = c.id),
    'goalsDone', (select count(*) from public.goals go where go.card_id = c.id and go.completed_at is not null),
    'lines', (select count(*) from private.card_lines(c.id) where done = 5),
    'groups', private.card_groups(c.id),
    -- Goals hidden only from some groups would be readable in the next one.
    'hiddenFromSome', (
      select count(distinct h.goal_id) from public.hidden_goals h join public.goals go on go.id = h.goal_id where go.card_id = c.id
    ),
    'isOver', exists (
      select 1 from public.group_members m join public.groups g on g.id = m.group_id
      where m.card_id = c.id and now() > g.ends_at
    )
  ) order by (select min(joined_at) from public.group_members m where m.card_id = c.id), c.id), '[]'::jsonb)
  from public.cards c
  where c.user_id = (select auth.uid())
    and exists (select 1 from public.group_members m where m.card_id = c.id);
$$;

create or replace function public.use_card(p_group uuid, p_card uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  g public.groups := private.require_active_group(p_group);
  old_card uuid;
  c public.cards;
begin
  select card_id into old_card from public.group_members
    where group_id = g.id and user_id = me for update;
  select * into c from public.cards where id = p_card and user_id = me for update;
  if c.id is null then
    raise exception 'You can only share your own card.' using errcode = '42501';
  end if;
  if old_card = c.id then
    raise exception 'This group already uses that card.';
  end if;
  if exists (select 1 from public.cards where id = old_card and status = 'locked') then
    raise exception 'Your card in this group is locked, so it cannot be replaced.';
  end if;
  perform private.require_active_card(c.id);
  -- Nobody may join with goals that were fixed after the others had to choose.
  if c.locked_at > g.lock_deadline then
    raise exception 'That card was locked after this group''s deadline. Ask the person who made the group to extend it.';
  end if;
  delete from public.hidden_goals h using public.goals go
    where go.id = h.goal_id and go.card_id = old_card and h.group_id = g.id;
  update public.group_members set card_id = c.id where group_id = g.id and user_id = me;
  delete from public.cards where id = old_card
    and not exists (select 1 from public.group_members where card_id = old_card);
end;
$$;

create or replace function public.separate_card(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  c public.cards;
  copy uuid;
begin
  perform private.require_active_group(p_group);
  select cards.* into c from public.cards
    join public.group_members m on m.card_id = cards.id
    where m.group_id = p_group and m.user_id = me for update;
  if c.id is null or (select count(*) from public.group_members where card_id = c.id) < 2 then
    raise exception 'This card is not shared with another group.';
  end if;
  if c.status = 'locked' then
    raise exception 'This card is locked, so it stays the same in all its groups.';
  end if;
  insert into public.cards (user_id) values (me) returning id into copy;
  insert into public.goals (card_id, text, difficulty, position, target, times, per, is_private)
    select copy, text, difficulty, position, target, times, per, is_private from public.goals where card_id = c.id;
  insert into public.hidden_goals (goal_id, group_id)
    select theirs.id, h.group_id from public.hidden_goals h
    join public.goals go on go.id = h.goal_id and go.card_id = c.id
    join public.goals theirs on theirs.card_id = copy and theirs.position = go.position
    where h.group_id = p_group;
  delete from public.hidden_goals h using public.goals go
    where go.id = h.goal_id and go.card_id = c.id and h.group_id = p_group;
  update public.group_members set card_id = copy where group_id = p_group and user_id = me;
end;
$$;

create or replace function public.my_card(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
  c public.cards;
begin
  select * into c from public.cards where id = (
    select card_id from public.group_members where group_id = g.id and user_id = auth.uid()
  );
  return jsonb_build_object(
    'groupName', g.name,
    'lockDeadline', g.lock_deadline,
    'endsAt', g.ends_at,
    'status', coalesce(c.status, 'none'),
    'groups', private.card_groups(c.id),
    'goals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', go.id,
        'text', go.text,
        'difficulty', go.difficulty,
        'position', go.position,
        'target', go.target,
        'times', go.times,
        'per', go.per,
        'isPrivate', go.is_private,
        'hiddenFrom', private.hidden_from(go.id),
        'hasPendingEdit', exists (
          select 1 from public.edit_requests r
          where r.goal_id = go.id and r.status = 'pending'
        )
      ) order by go.position)
      from public.goals go where go.card_id = c.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.save_card(p_group uuid, p_goals jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  my_card uuid;
  c public.cards;
begin
  perform private.require_active_group(p_group);
  if p_goals is null or jsonb_typeof(p_goals) <> 'array' or jsonb_array_length(p_goals) > 25 then
    raise exception 'A card can have up to 25 goals.';
  end if;

  -- The row lock stops two first saves from making two cards.
  select card_id into my_card from public.group_members
    where group_id = p_group and user_id = me for update;
  if my_card is null then
    insert into public.cards (user_id) values (me) returning id into my_card;
    update public.group_members set card_id = my_card where group_id = p_group and user_id = me;
  end if;
  select * into c from public.cards where id = my_card for update;
  if c.status = 'locked' then
    raise exception 'This card is locked. Ask your group to approve an edit instead.';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_goals) e
    where private.square_difficulty((e ->> 'position')::integer)
      is distinct from (e ->> 'difficulty')::integer
  ) then
    raise exception 'Each square has a fixed difficulty. Refresh the page and try again.';
  end if;
  perform private.check_counter((e ->> 'target')::integer, (e ->> 'times')::integer, e ->> 'per')
    from jsonb_array_elements(p_goals) e;

  delete from public.goals where card_id = c.id;
  insert into public.goals (card_id, text, difficulty, position, target, times, per, is_private)
  select c.id, trim(e ->> 'text'), (e ->> 'difficulty')::smallint,
    (e ->> 'position')::smallint, (e ->> 'target')::integer,
    (e ->> 'times')::smallint, e ->> 'per',
    coalesce((e ->> 'isPrivate')::boolean, false)
  from jsonb_array_elements(p_goals) e;
  -- A group that stopped using the card since the page opened is left out.
  insert into public.hidden_goals (goal_id, group_id)
  select distinct go.id, m.group_id
  from jsonb_array_elements(p_goals) e
  cross join lateral jsonb_array_elements_text(
    case when jsonb_typeof(e -> 'hiddenFrom') = 'array' then e -> 'hiddenFrom' else '[]'::jsonb end
  ) hidden_from
  join public.goals go on go.card_id = c.id and go.position = (e ->> 'position')::smallint
  join public.group_members m on m.card_id = c.id and m.group_id::text = hidden_from
  where not go.is_private;
  perform private.check_hidden(c.id);
  update public.cards set updated_at = now() where id = c.id;
end;
$$;

create or replace function public.group_requests(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id,
      'playerName', p.display_name,
      'isMine', c.user_id = auth.uid(),
      'status', r.status,
      'difficulty', go.difficulty,
      'isPrivate', private.is_hidden(go.id, g.id),
      'oldText', case when private.is_hidden(go.id, g.id) and c.user_id <> auth.uid() then null else r.old_text end,
      'newText', case when private.is_hidden(go.id, g.id) and c.user_id <> auth.uid() then null else r.new_text end,
      'oldTarget', case when private.is_hidden(go.id, g.id) and c.user_id <> auth.uid() then null else r.old_target end,
      'newTarget', case when private.is_hidden(go.id, g.id) and c.user_id <> auth.uid() then null else r.new_target end,
      'oldTimes', case when private.is_hidden(go.id, g.id) and c.user_id <> auth.uid() then null else r.old_times end,
      'newTimes', case when private.is_hidden(go.id, g.id) and c.user_id <> auth.uid() then null else r.new_times end,
      'oldPer', case when private.is_hidden(go.id, g.id) and c.user_id <> auth.uid() then null else r.old_per end,
      'newPer', case when private.is_hidden(go.id, g.id) and c.user_id <> auth.uid() then null else r.new_per end,
      'approvals', (select count(*) from public.edit_votes v where v.request_id = r.id and v.approve),
      'needed', (select count(*) from private.card_voters(c.id)),
      'myVote', (select v.approve from public.edit_votes v
                 where v.request_id = r.id and v.voter_id = auth.uid())
    ) order by (r.status = 'pending') desc, r.created_at desc)
    from public.edit_requests r
    join public.goals go on go.id = r.goal_id
    join public.cards c on c.id = go.card_id
    join public.profiles p on p.id = c.user_id
    where private.uses_card(g.id, c.id)
  ), '[]'::jsonb);
end;
$$;

-- A photo is readable if any group shares it with the viewer and may see its goal.
create or replace function private.can_see_proof(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.proof_goal(p_name) proof
    where owner_id = (select auth.uid())
      or (photo_path = p_name and exists (
        select 1 from public.goals go
        join public.group_members m on m.card_id = go.card_id
        where go.id = proof.goal_id and private.is_member(m.group_id) and not private.is_hidden(go.id, m.group_id)
      ))
  );
$$;

create or replace function public.group_challenges(p_group uuid) returns jsonb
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
      'isPrivate', private.is_hidden(go.id, g.id),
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
      select not private.is_hidden(go.id, g.id) or c.user_id = auth.uid() as shown,
        go.completed_at is not distinct from ch.completed_at as same
    ) s
    where ch.group_id = g.id and ch.status <> 'withdrawn'
  ), '[]'::jsonb);
end;
$$;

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
  select * into c from public.cards where id = (
    select card_id from public.group_members where group_id = g.id and user_id = player
  );
  return jsonb_build_object(
    'groupName', g.name,
    'playerName', (select display_name from public.profiles where id = player),
    'isMine', mine,
    'status', coalesce(c.status, 'none'),
    'isOver', exists (
      select 1 from public.group_members m join public.groups other on other.id = m.group_id
      where m.card_id = c.id and now() > other.ends_at
    ),
    -- Friends are not told which other groups use the card.
    'groups', case when mine then private.card_groups(c.id) else '[]'::jsonb end,
    'goals', case when c.status = 'locked' then (
      select jsonb_agg(jsonb_build_object(
        'id', go.id,
        'position', go.position,
        'difficulty', go.difficulty,
        'isPrivate', case when mine then go.is_private else private.is_hidden(go.id, g.id) end,
        'hiddenFrom', case when mine then private.hidden_from(go.id) else '[]'::jsonb end,
        'completedAt', go.completed_at,
        'text', case when mine or not private.is_hidden(go.id, g.id) then go.text end,
        'target', case when mine or not private.is_hidden(go.id, g.id) then go.target end,
        'progress', case when mine or not private.is_hidden(go.id, g.id) then go.progress else 0 end,
        'times', case when mine or not private.is_hidden(go.id, g.id) then go.times end,
        'per', case when mine or not private.is_hidden(go.id, g.id) then go.per end,
        -- This week or month first, then the one before it.
        'periods', case when mine or not private.is_hidden(go.id, g.id) then private.recent_periods(go) end,
        'note', case when mine or not private.is_hidden(go.id, g.id) then go.note end,
        'photo', case when mine or not private.is_hidden(go.id, g.id) then go.photo_path end,
        'hasPendingEdit', exists (
          select 1 from public.edit_requests r
          where r.goal_id = go.id and r.status = 'pending'
        ),
        -- This group's own challenge comes first. Owners also see one from elsewhere.
        'challenge', (
          select ch.status from public.challenges ch
          where ch.goal_id = go.id and ch.completed_at = go.completed_at
            and (ch.group_id = g.id and ch.status = 'accepted' or ch.status = 'open' and (mine or ch.group_id = g.id))
          order by ch.status = 'open' desc limit 1
        ),
        'challengeGroupId', (
          select ch.group_id from public.challenges ch
          where ch.goal_id = go.id and ch.status = 'open' and (mine or ch.group_id = g.id)
          order by ch.group_id = g.id desc limit 1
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

create or replace function public.group_activity(p_group uuid, p_limit integer default 50) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'cardId', e.card_id,
      'kind', e.kind,
      'slot', e.slot,
      'at', e.happened_at,
      'playerId', e.player_id,
      'playerName', p.display_name,
      'isMe', e.player_id = auth.uid(),
      'difficulty', go.difficulty,
      'isPrivate', go.id is not null and private.is_hidden(go.id, g.id),
      'text', case when not private.is_hidden(go.id, g.id) or e.player_id = auth.uid() then go.text end,
      'note', case when not private.is_hidden(go.id, g.id) or e.player_id = auth.uid() then go.note end,
      'photo', case when not private.is_hidden(go.id, g.id) or e.player_id = auth.uid() then go.photo_path end,
      'reactions', (
        select coalesce(jsonb_agg(jsonb_build_object('emoji', emoji, 'count', n, 'mine', mine) order by emoji), '[]'::jsonb)
        from (
          select r.emoji, count(*) as n, bool_or(r.user_id = auth.uid()) as mine
          from public.reactions r
          where r.card_id = e.card_id and r.kind = e.kind and r.slot = e.slot
            and exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = r.user_id)
          group by r.emoji
        ) totals
      )
    ) order by e.happened_at desc, e.kind desc, e.slot, e.card_id)
    from (
      -- A line goes above the goal that finished it, and "line" sorts after "goal".
      select * from private.events(g.id)
      order by happened_at desc, kind desc, slot, card_id
      limit least(greatest(coalesce(p_limit, 50), 1), 200)
    ) e
    join public.profiles p on p.id = e.player_id
    left join public.goals go on go.id = e.goal_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.group_version(p_group uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
begin
  return md5(concat_ws('|',
    g.name, g.lock_deadline, g.ends_at, now() > g.ends_at,
    (select string_agg(concat_ws(',', p.id, p.display_name, c.status), ';' order by p.id)
     from public.group_members m
     join public.profiles p on p.id = m.user_id
     left join public.cards c on c.id = m.card_id
     where m.group_id = g.id),
    (select string_agg(concat_ws(',', go.id, go.completed_at,
        case when not private.is_hidden(go.id, g.id) then concat_ws(',', go.text, go.target, go.progress, go.note, go.photo_path,
          go.times, go.per, private.recent_periods(go)) end
      ), ';' order by go.id)
     from public.goals go join public.cards c on c.id = go.card_id
     where private.uses_card(g.id, c.id) and c.status = 'locked'),
    (select string_agg(concat_ws(',', r.id, r.status,
        (select count(*) from public.edit_votes v where v.request_id = r.id)), ';' order by r.id)
     from public.edit_requests r
     join public.goals go on go.id = r.goal_id
     join public.cards c on c.id = go.card_id
     where private.uses_card(g.id, c.id)),
    (select string_agg(concat_ws(',', ch.id, ch.status,
        (select string_agg(concat(v.voter_id, v.accept), '' order by v.voter_id)
         from public.challenge_votes v where v.challenge_id = ch.id)), ';' order by ch.id)
     from public.challenges ch
     join public.goals go on go.id = ch.goal_id
     join public.cards c on c.id = go.card_id
     where private.uses_card(g.id, c.id)),
    (select string_agg(concat_ws(',', r.card_id, r.kind, r.slot, r.user_id, r.emoji), ';'
        order by r.card_id, r.kind, r.slot, r.user_id, r.emoji)
     from public.reactions r join public.cards c on c.id = r.card_id
     where private.uses_card(g.id, c.id))
  ));
end;
$$;

create or replace function public.group_results(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
begin
  if now() <= g.ends_at then
    raise exception 'The game has not ended yet.';
  end if;
  return jsonb_build_object(
    'name', g.name,
    'endsAt', g.ends_at,
    'standings', public.leaderboard(g.id),
    -- The first finished goal, the first finished line and the goal with the most
    -- reactions. Each is missing if it never happened.
    'moments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'moment', m.moment,
        'kind', m.kind,
        'slot', m.slot,
        'at', m.happened_at,
        'playerName', p.display_name,
        'isMe', m.player_id = auth.uid(),
        'text', case when not private.is_hidden(go.id, g.id) or m.player_id = auth.uid() then go.text end,
        'reactions', m.reactions
      ) order by m.nth)
      from (
        (select 1 as nth, 'first-goal' as moment, e.*, null::bigint as reactions
         from private.events(g.id) e where e.kind = 'goal'
         order by e.happened_at, e.card_id, e.slot limit 1)
        union all
        (select 2, 'first-line', e.*, null::bigint
         from private.events(g.id) e where e.kind = 'line'
         order by e.happened_at, e.card_id, e.slot limit 1)
        union all
        (select 3, 'favourite', e.*, r.n
         from private.events(g.id) e
         cross join lateral (
           select count(*) as n from public.reactions x
           where x.card_id = e.card_id and x.kind = e.kind and x.slot = e.slot
             and exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = x.user_id)
         ) r
         where e.kind = 'goal' and r.n > 0
         order by r.n desc, e.happened_at, e.card_id, e.slot limit 1)
      ) m
      join public.profiles p on p.id = m.player_id
      left join public.goals go on go.id = m.goal_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function
  private.is_hidden(uuid, uuid), private.hidden_from(uuid), private.check_hidden(uuid)
  from public, anon, authenticated;
revoke all on function public.hide_goal(uuid, boolean, jsonb) from public, anon;
grant execute on function public.hide_goal(uuid, boolean, jsonb) to authenticated;
