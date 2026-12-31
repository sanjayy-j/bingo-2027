-- Every change to the game goes through one of these functions.
-- Errors raised with the default code (P0001) are written for players to read.

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      'Player'
    ), 40),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to continue.' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

-- Returns the group, or the same error whether it is missing or not yours.
create function private.require_group(p_group uuid) returns public.groups
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups;
begin
  perform private.require_user();
  select * into g from public.groups where id = p_group;
  if g.id is null or not private.is_member(p_group) then
    raise exception 'This group does not exist, or you are not in it.'
      using errcode = '42501';
  end if;
  return g;
end;
$$;

create function private.require_active_group(p_group uuid) returns public.groups
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
begin
  if now() > g.ends_at then
    raise exception 'The game has ended, so cards can no longer change.';
  end if;
  return g;
end;
$$;

-- Profile ---------------------------------------------------------------

create function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'displayName', display_name)
  from public.profiles where id = (select auth.uid());
$$;

create function public.set_display_name(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 40 then
    raise exception 'Use a name between 1 and 40 characters.';
  end if;
  update public.profiles set display_name = trim(p_name) where id = me;
end;
$$;

-- Groups ----------------------------------------------------------------

create function public.create_group(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  new_id uuid;
begin
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 50 then
    raise exception 'Use a group name between 1 and 50 characters.';
  end if;
  if (select count(*) from public.groups where owner_id = me) >= 20 then
    raise exception 'You have reached the limit of 20 groups.';
  end if;
  insert into public.groups (name, owner_id) values (trim(p_name), me)
    returning id into new_id;
  insert into public.group_members (group_id, user_id) values (new_id, me);
  return new_id;
end;
$$;

create function public.invite_preview(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  return (
    select jsonb_build_object(
      'groupId', g.id,
      'name', g.name,
      'memberCount', (select count(*) from public.group_members m where m.group_id = g.id),
      'isMember', exists (
        select 1 from public.group_members m where m.group_id = g.id and m.user_id = me
      )
    )
    from public.groups g where g.invite_code = p_code
  );
end;
$$;

create function public.join_group(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  g public.groups;
begin
  -- The row lock stops two people taking the last place at the same moment.
  select * into g from public.groups where invite_code = p_code for update;
  if g.id is null then
    raise exception 'This invite link does not work. Ask your friend for a new one.';
  end if;
  if exists (select 1 from public.group_members where group_id = g.id and user_id = me) then
    return g.id;
  end if;
  if now() > g.ends_at then
    raise exception 'This game has already ended.';
  end if;
  if (select count(*) from public.group_members where group_id = g.id) >= 10 then
    raise exception 'This group is full. A group can have up to 10 players.';
  end if;
  insert into public.group_members (group_id, user_id) values (g.id, me);
  return g.id;
end;
$$;

create function public.set_lock_deadline(p_group uuid, p_deadline timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups := private.require_active_group(p_group);
begin
  if g.owner_id <> auth.uid() then
    raise exception 'Only the person who made the group can change the deadline.';
  end if;
  if p_deadline is null or p_deadline <= now() or p_deadline > g.ends_at then
    raise exception 'Pick a date from today up to the end of the game.';
  end if;
  update public.groups set lock_deadline = p_deadline where id = p_group;
end;
$$;

create function public.my_groups() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id,
    'name', g.name,
    'memberCount', (select count(*) from public.group_members x where x.group_id = g.id),
    'cardStatus', coalesce(c.status, 'none')
  ) order by m.joined_at), '[]'::jsonb)
  from public.group_members m
  join public.groups g on g.id = m.group_id
  left join public.cards c on c.group_id = g.id and c.user_id = m.user_id
  where m.user_id = (select auth.uid());
$$;

create function public.group_overview(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
begin
  return jsonb_build_object(
    'id', g.id,
    'name', g.name,
    'inviteCode', g.invite_code,
    'lockDeadline', g.lock_deadline,
    'endsAt', g.ends_at,
    'isOwner', g.owner_id = auth.uid(),
    'requestsToAnswer', (
      select count(*)
      from public.edit_requests r
      join public.goals go on go.id = r.goal_id
      join public.cards c on c.id = go.card_id
      where c.group_id = g.id and r.status = 'pending' and c.user_id <> auth.uid()
        and not exists (
          select 1 from public.edit_votes v
          where v.request_id = r.id and v.voter_id = auth.uid()
        )
    ),
    'members', (
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'displayName', p.display_name,
        'isMe', p.id = auth.uid(),
        'cardStatus', coalesce(c.status, 'none')
      ) order by m.joined_at, p.id)
      from public.group_members m
      join public.profiles p on p.id = m.user_id
      left join public.cards c on c.group_id = m.group_id and c.user_id = m.user_id
      where m.group_id = g.id
    )
  );
end;
$$;

-- Cards -----------------------------------------------------------------

create function public.my_card(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
  c public.cards;
begin
  select * into c from public.cards where group_id = g.id and user_id = auth.uid();
  return jsonb_build_object(
    'groupName', g.name,
    'lockDeadline', g.lock_deadline,
    'endsAt', g.ends_at,
    'status', coalesce(c.status, 'none'),
    'goals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', go.id,
        'text', go.text,
        'difficulty', go.difficulty,
        'position', go.position,
        'target', go.target,
        'isPrivate', go.is_private,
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

-- Replaces the whole draft. p_goals is a list of
-- {text, difficulty, position, target, isPrivate}.
create function public.save_card(p_group uuid, p_goals jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  c public.cards;
begin
  perform private.require_active_group(p_group);
  if p_goals is null or jsonb_typeof(p_goals) <> 'array' or jsonb_array_length(p_goals) > 25 then
    raise exception 'A card can have up to 25 goals.';
  end if;

  insert into public.cards (group_id, user_id) values (p_group, me)
    on conflict (group_id, user_id) do nothing;
  select * into c from public.cards
    where group_id = p_group and user_id = me for update;
  if c.status = 'locked' then
    raise exception 'This card is locked. Ask your group to approve an edit instead.';
  end if;

  if (select count(*) from jsonb_array_elements(p_goals) e
      where (e ->> 'isPrivate')::boolean) > 2 then
    raise exception 'You can keep up to 2 goals private.';
  end if;

  delete from public.goals where card_id = c.id;
  insert into public.goals (card_id, text, difficulty, position, target, is_private)
  select c.id, trim(e ->> 'text'), (e ->> 'difficulty')::smallint,
    (e ->> 'position')::smallint, (e ->> 'target')::integer,
    coalesce((e ->> 'isPrivate')::boolean, false)
  from jsonb_array_elements(p_goals) e;
  update public.cards set updated_at = now() where id = c.id;
end;
$$;

create function public.lock_card(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  g public.groups := private.require_active_group(p_group);
  c public.cards;
  counts integer[];
begin
  select * into c from public.cards
    where group_id = p_group and user_id = me for update;
  if c.id is null then
    raise exception 'Add your 25 goals before locking the card.';
  end if;
  if c.status = 'locked' then
    raise exception 'This card is already locked.';
  end if;
  if now() > g.lock_deadline then
    raise exception 'The locking deadline has passed. Ask the person who made the group to extend it.';
  end if;
  select array_agg(n order by d) into counts from (
    select d, (select count(*)::integer from public.goals go
               where go.card_id = c.id and go.difficulty = d) as n
    from generate_series(1, 5) d
  ) totals;
  -- Difficulty 1 to 5 must appear 4, 8, 8, 4 and 1 times, which makes 25.
  if counts <> array[4, 8, 8, 4, 1] then
    raise exception 'The difficulty counts are not right yet, so the card cannot be locked.';
  end if;
  update public.cards set status = 'locked', locked_at = now(), updated_at = now()
    where id = c.id;
end;
$$;

-- Edits to a locked card --------------------------------------------------

-- Applies the edit once every other current player has approved it.
create function private.settle_edit(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.edit_requests;
  c public.cards;
begin
  select * into r from public.edit_requests where id = p_request;
  select cards.* into c from public.cards
    join public.goals on goals.card_id = cards.id where goals.id = r.goal_id;
  if r.status <> 'pending' or exists (
    select 1 from public.group_members m
    where m.group_id = c.group_id and m.user_id <> c.user_id
      and not exists (
        select 1 from public.edit_votes v
        where v.request_id = r.id and v.voter_id = m.user_id and v.approve
      )
  ) then
    return;
  end if;
  update public.goals set text = r.new_text, target = r.new_target where id = r.goal_id;
  update public.edit_requests set status = 'approved', resolved_at = now() where id = r.id;
end;
$$;
revoke all on function private.settle_edit(uuid) from public, anon, authenticated;

create function public.request_goal_edit(p_goal uuid, p_text text, p_target integer)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  go public.goals;
  c public.cards;
  new_id uuid;
begin
  select * into go from public.goals where id = p_goal;
  select * into c from public.cards where id = go.card_id;
  if c.id is null or c.user_id <> me then
    raise exception 'You can only edit goals on your own card.' using errcode = '42501';
  end if;
  perform private.require_active_group(c.group_id);
  if c.status <> 'locked' then
    raise exception 'This card is still a draft, so you can edit it directly.';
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

create function public.vote_on_edit(p_request uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  r public.edit_requests;
  c public.cards;
begin
  select * into r from public.edit_requests where id = p_request for update;
  select cards.* into c from public.cards
    join public.goals on goals.card_id = cards.id where goals.id = r.goal_id;
  if c.id is null or not private.is_member(c.group_id) then
    raise exception 'This request does not exist, or you are not in its group.'
      using errcode = '42501';
  end if;
  perform private.require_active_group(c.group_id);
  if c.user_id = me then
    raise exception 'You cannot approve your own edit.';
  end if;
  if r.status <> 'pending' then
    raise exception 'This request has already been settled.';
  end if;
  if p_approve is null then
    raise exception 'Choose approve or reject.';
  end if;
  insert into public.edit_votes (request_id, voter_id, approve)
    values (r.id, me, p_approve)
    on conflict (request_id, voter_id) do update set approve = excluded.approve;
  if p_approve then
    perform private.settle_edit(r.id);
  else
    update public.edit_requests set status = 'rejected', resolved_at = now() where id = r.id;
  end if;
end;
$$;

create function public.cancel_edit(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  update public.edit_requests r set status = 'cancelled', resolved_at = now()
  from public.goals go join public.cards c on c.id = go.card_id
  where r.id = p_request and go.id = r.goal_id and c.user_id = me and r.status = 'pending';
  if not found then
    raise exception 'This request can no longer be cancelled.';
  end if;
end;
$$;

create function public.group_requests(p_group uuid) returns jsonb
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
      'isPrivate', go.is_private,
      'oldText', case when go.is_private and c.user_id <> auth.uid() then null else r.old_text end,
      'newText', case when go.is_private and c.user_id <> auth.uid() then null else r.new_text end,
      'oldTarget', case when go.is_private and c.user_id <> auth.uid() then null else r.old_target end,
      'newTarget', case when go.is_private and c.user_id <> auth.uid() then null else r.new_target end,
      'approvals', (select count(*) from public.edit_votes v where v.request_id = r.id and v.approve),
      'needed', (select count(*) from public.group_members m
                 where m.group_id = g.id and m.user_id <> c.user_id),
      'myVote', (select v.approve from public.edit_votes v
                 where v.request_id = r.id and v.voter_id = auth.uid())
    ) order by (r.status = 'pending') desc, r.created_at desc)
    from public.edit_requests r
    join public.goals go on go.id = r.goal_id
    join public.cards c on c.id = go.card_id
    join public.profiles p on p.id = c.user_id
    where c.group_id = g.id
  ), '[]'::jsonb);
end;
$$;

-- A tiny query for the daily check that keeps a free project awake.
create function public.ping() returns integer
language sql stable set search_path = '' as $$ select 1; $$;

-- Permissions ---------------------------------------------------------------

revoke all on function
  private.handle_new_user(), private.require_user(),
  private.require_group(uuid), private.require_active_group(uuid)
  from public, anon, authenticated;

revoke all on function
  public.my_profile(), public.set_display_name(text), public.create_group(text),
  public.invite_preview(text), public.join_group(text),
  public.set_lock_deadline(uuid, timestamptz), public.my_groups(),
  public.group_overview(uuid), public.my_card(uuid), public.save_card(uuid, jsonb),
  public.lock_card(uuid), public.request_goal_edit(uuid, text, integer),
  public.vote_on_edit(uuid, boolean), public.cancel_edit(uuid),
  public.group_requests(uuid), public.ping()
  from public, anon;

grant execute on function
  public.my_profile(), public.set_display_name(text), public.create_group(text),
  public.invite_preview(text), public.join_group(text),
  public.set_lock_deadline(uuid, timestamptz), public.my_groups(),
  public.group_overview(uuid), public.my_card(uuid), public.save_card(uuid, jsonb),
  public.lock_card(uuid), public.request_goal_edit(uuid, text, integer),
  public.vote_on_edit(uuid, boolean), public.cancel_edit(uuid),
  public.group_requests(uuid)
  to authenticated;
grant execute on function public.ping() to anon, authenticated;
