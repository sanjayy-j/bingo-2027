-- Progress counters, and a photo as proof of a finished goal.

alter table public.goals
  add column photo_path text,
  add constraint photo_needs_completion check (photo_path is null or completed_at is not null);

-- Locks and returns one of the caller's goals, if the game allows changing it.
create function private.own_goal(p_goal uuid) returns public.goals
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
  if c.status <> 'locked' then
    raise exception 'Lock your card first.';
  end if;
  return go;
end;
$$;

-- Progress ------------------------------------------------------------------

create function public.set_progress(p_goal uuid, p_progress integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  go public.goals := private.own_goal(p_goal);
begin
  if go.completed_at is not null then
    raise exception 'This goal is already done.';
  end if;
  if go.target is null then
    raise exception 'Add a counter to this goal first.';
  end if;
  if p_progress is null or p_progress not between 0 and 1000000 then
    raise exception 'Use a number between 0 and 1,000,000.';
  end if;
  update public.goals set progress = p_progress where id = go.id;
end;
$$;

-- A counter only helps with counting. It does not change what the goal says, so
-- a goal without one can get it after locking. Changing it later is an edit.
create function public.add_counter(p_goal uuid, p_target integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  go public.goals := private.own_goal(p_goal);
begin
  if go.completed_at is not null then
    raise exception 'This goal is already done.';
  end if;
  if go.target is not null then
    raise exception 'This goal already has a counter. Ask your group to approve an edit to change it.';
  end if;
  if exists (select 1 from public.edit_requests where goal_id = go.id and status = 'pending') then
    raise exception 'This goal has an edit waiting for approval. Cancel it or wait for an answer first.';
  end if;
  if p_target is null or p_target not between 1 and 1000000 then
    raise exception 'Use a number between 1 and 1,000,000.';
  end if;
  update public.goals set target = p_target where id = go.id;
end;
$$;

-- Photos --------------------------------------------------------------------
-- Stored privately as <group>/<goal>/<random>.jpg and opened with signed links.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proofs', 'proofs', false, 4194304, array['image/jpeg']);

-- The goal a photo belongs to, if its address has the right shape.
create function private.proof_goal(p_name text) returns table (
  goal_id uuid, group_id uuid, owner_id uuid, photo_path text, is_private boolean, is_open boolean
)
language sql stable security definer set search_path = '' as $$
  select go.id, c.group_id, c.user_id, go.photo_path, go.is_private,
    c.status = 'locked' and now() <= g.ends_at
  from public.goals go
  join public.cards c on c.id = go.card_id
  join public.groups g on g.id = c.group_id
  where p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and go.id::text = split_part(p_name, '/', 2)
    and c.group_id::text = split_part(p_name, '/', 1);
$$;

create function private.can_add_proof(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.proof_goal(p_name) where owner_id = (select auth.uid()) and is_open
  );
$$;

-- Friends see a photo only while it belongs to a finished goal that is not private.
create function private.can_see_proof(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.proof_goal(p_name)
    where owner_id = (select auth.uid())
      or (photo_path = p_name and not is_private and private.is_member(group_id))
  );
$$;

-- A photo in use stays until its goal stops pointing at it.
create function private.can_remove_proof(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.proof_goal(p_name)
    where owner_id = (select auth.uid()) and photo_path is distinct from p_name
  );
$$;

create policy "Add proof to own goals" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'proofs' and private.can_add_proof(name));
create policy "See proof in own groups" on storage.objects
  for select to authenticated
  using (bucket_id = 'proofs' and private.can_see_proof(name));
create policy "Remove own unused proof" on storage.objects
  for delete to authenticated
  using (bucket_id = 'proofs' and private.can_remove_proof(name));

-- Checks that an uploaded photo belongs to this goal.
create function private.require_proof(p_goal uuid, p_photo text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_photo is not null and not (
    exists (select 1 from private.proof_goal(p_photo) where goal_id = p_goal)
    and exists (select 1 from storage.objects where bucket_id = 'proofs' and name = p_photo)
  ) then
    raise exception 'The photo did not upload. Try again.';
  end if;
end;
$$;

create function private.clean_note(p_note text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  -- trim() alone would leave line breaks.
  note text := nullif(btrim(p_note, E' \t\r\n'), '');
begin
  if char_length(note) > 300 then
    raise exception 'Use up to 300 characters for the note.';
  end if;
  return note;
end;
$$;

-- As before, with an optional photo.
drop function public.complete_goal(uuid, text);
create function public.complete_goal(p_goal uuid, p_note text default null, p_photo text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  go public.goals := private.own_goal(p_goal);
begin
  if go.completed_at is not null then
    raise exception 'This goal is already done.';
  end if;
  if exists (select 1 from public.edit_requests where goal_id = go.id and status = 'pending') then
    raise exception 'This goal has an edit waiting for approval. Cancel it or wait for an answer first.';
  end if;
  perform private.require_proof(go.id, p_photo);
  update public.goals
    set completed_at = now(), note = private.clean_note(p_note), photo_path = p_photo
    where id = go.id;
end;
$$;

-- Changes the note of a finished goal, and its photo if a new one is given.
create function public.update_proof(p_goal uuid, p_note text, p_photo text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  go public.goals := private.own_goal(p_goal);
begin
  if go.completed_at is null then
    raise exception 'Mark this goal as done first.';
  end if;
  perform private.require_proof(go.id, p_photo);
  update public.goals
    set note = private.clean_note(p_note), photo_path = coalesce(p_photo, photo_path)
    where id = go.id;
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
  update public.goals set completed_at = null, note = null, photo_path = null where id = go.id;
end;
$$;

-- As before, with progress and photos.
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
  private.own_goal(uuid), private.proof_goal(text), private.require_proof(uuid, text),
  private.clean_note(text)
  from public, anon, authenticated;
revoke all on function
  private.can_add_proof(text), private.can_see_proof(text), private.can_remove_proof(text)
  from public, anon;
grant execute on function
  private.can_add_proof(text), private.can_see_proof(text), private.can_remove_proof(text)
  to authenticated;
revoke all on function
  public.set_progress(uuid, integer), public.add_counter(uuid, integer),
  public.complete_goal(uuid, text, text), public.update_proof(uuid, text, text)
  from public, anon;
grant execute on function
  public.set_progress(uuid, integer), public.add_counter(uuid, integer),
  public.complete_goal(uuid, text, text), public.update_proof(uuid, text, text)
  to authenticated;
