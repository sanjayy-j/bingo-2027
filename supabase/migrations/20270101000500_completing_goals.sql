-- Marking goals as done, undoing them, and working out finished lines.

alter table public.goals
  add column completed_at timestamptz,
  add column note text check (char_length(note) between 1 and 300),
  add constraint note_needs_completion check (note is null or completed_at is not null);

-- The 5 rows, 5 columns and 2 diagonals, as the positions of their squares.
create function private.lines() returns table (line integer, squares integer[])
language sql immutable set search_path = '' as $$
  select r, array(select r * 5 + i from generate_series(0, 4) i) from generate_series(0, 4) r
  union all
  select 5 + c, array(select i * 5 + c from generate_series(0, 4) i) from generate_series(0, 4) c
  union all
  values (10, array[0, 6, 12, 18, 24]), (11, array[4, 8, 12, 16, 20]);
$$;

-- Every line of a card, with how many goals are done and when the last one was.
create function private.card_lines(p_card uuid)
returns table (line integer, squares integer[], done integer, finished_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.line, l.squares, count(go.completed_at)::integer,
    case when count(go.completed_at) = 5 then max(go.completed_at) end
  from private.lines() l
  join public.goals go on go.card_id = p_card and go.position = any (l.squares)
  group by l.line, l.squares;
$$;
revoke all on function private.lines(), private.card_lines(uuid)
  from public, anon, authenticated;

create function public.complete_goal(p_goal uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  -- trim() alone would leave line breaks.
  clean_note text := nullif(btrim(p_note, E' \t\r\n'), '');
  go public.goals;
  c public.cards;
begin
  -- The row lock stops an edit being requested while the goal is marked as done.
  select * into go from public.goals where id = p_goal for update;
  select * into c from public.cards where id = go.card_id;
  if c.id is null or c.user_id <> me then
    raise exception 'You can only complete goals on your own card.' using errcode = '42501';
  end if;
  perform private.require_active_group(c.group_id);
  if c.status <> 'locked' then
    raise exception 'Lock your card before marking goals as done.';
  end if;
  if go.completed_at is not null then
    raise exception 'This goal is already done.';
  end if;
  if exists (select 1 from public.edit_requests where goal_id = go.id and status = 'pending') then
    raise exception 'This goal has an edit waiting for approval. Cancel it or wait for an answer first.';
  end if;
  if char_length(clean_note) > 300 then
    raise exception 'Use up to 300 characters for the note.';
  end if;
  update public.goals set completed_at = now(), note = clean_note where id = go.id;
end;
$$;

create function public.undo_goal(p_goal uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  go public.goals;
  c public.cards;
begin
  select * into go from public.goals where id = p_goal for update;
  select * into c from public.cards where id = go.card_id;
  if c.id is null or c.user_id <> me then
    raise exception 'You can only change goals on your own card.' using errcode = '42501';
  end if;
  perform private.require_active_group(c.group_id);
  if go.completed_at is null then
    raise exception 'This goal is not marked as done.';
  end if;
  update public.goals set completed_at = null, note = null where id = go.id;
end;
$$;

-- As before, but a finished goal can no longer be changed into another one.
create or replace function public.request_goal_edit(p_goal uuid, p_text text, p_target integer)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  go public.goals;
  c public.cards;
  new_id uuid;
begin
  select * into go from public.goals where id = p_goal for update;
  select * into c from public.cards where id = go.card_id;
  if c.id is null or c.user_id <> me then
    raise exception 'You can only edit goals on your own card.' using errcode = '42501';
  end if;
  perform private.require_active_group(c.group_id);
  if c.status <> 'locked' then
    raise exception 'This card is still a draft, so you can edit it directly.';
  end if;
  if go.completed_at is not null then
    raise exception 'This goal is already done, so it cannot be edited.';
  end if;
  if char_length(trim(coalesce(p_text, ''))) not between 1 and 120 then
    raise exception 'Use between 1 and 120 characters for the goal.';
  end if;
  if p_target is not null and p_target not between 1 and 1000000 then
    raise exception 'Use a target between 1 and 1,000,000.';
  end if;
  if trim(p_text) = go.text and p_target is not distinct from go.target then
    raise exception 'Change the goal before asking for approval.';
  end if;
  insert into public.edit_requests (goal_id, old_text, new_text, old_target, new_target)
    values (go.id, go.text, trim(p_text), go.target, p_target)
    on conflict (goal_id) where status = 'pending' do nothing
    returning id into new_id;
  if new_id is null then
    raise exception 'This goal already has an edit waiting for approval.';
  end if;
  perform private.settle_edit(new_id);
end;
$$;

-- A locked card, for its owner or anyone else in the group. Drafts stay hidden,
-- and friends get a private goal's difficulty and status but not its words.
create function public.player_card(p_group uuid, p_player uuid default null) returns jsonb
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
        'note', case when mine or not go.is_private then go.note end,
        'hasPendingEdit', exists (
          select 1 from public.edit_requests r
          where r.goal_id = go.id and r.status = 'pending'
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
  public.complete_goal(uuid, text), public.undo_goal(uuid), public.player_card(uuid, uuid)
  from public, anon;
grant execute on function
  public.complete_goal(uuid, text), public.undo_goal(uuid), public.player_card(uuid, uuid)
  to authenticated;
