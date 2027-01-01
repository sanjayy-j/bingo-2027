-- Counters that start again every week or month, such as "4 times a week for 13 weeks".
-- On such a goal, "target" is the number of weeks or months, and "progress" is how
-- many of them have reached the number of times, so they do not have to be in a row.

alter table public.goals
  add column times smallint check (times between 1 and 1000),
  add column per text check (per in ('week', 'month')),
  add constraint repeating_counter check (
    (times is null) = (per is null) and (per is null or target is not null)
  );
alter table public.edit_requests
  add column old_times smallint,
  add column new_times smallint,
  add column old_per text,
  add column new_per text;

-- What was counted in each week or month. Weeks start on Monday, in India.
create table public.goal_periods (
  goal_id uuid not null references public.goals (id) on delete cascade,
  starts_on date not null,
  count integer not null check (count between 0 and 1000000),
  primary key (goal_id, starts_on)
);
alter table public.goal_periods enable row level security;
revoke all on public.goal_periods from public, anon, authenticated;

create function private.period_start(p_per text, p_at timestamptz default now()) returns date
language sql stable set search_path = '' as $$
  select date_trunc(p_per, p_at at time zone 'Asia/Kolkata')::date;
$$;

create function private.check_counter(p_target integer, p_times integer, p_per text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_per is null and p_times is null then
    if p_target is not null and p_target not between 1 and 1000000 then
      raise exception 'Use a target between 1 and 1,000,000.';
    end if;
    return;
  end if;
  if p_per is null or p_per not in ('week', 'month') or p_times is null or p_times not between 1 and 1000 then
    raise exception 'Use between 1 and 1,000 times a week or month.';
  end if;
  if p_target is null or p_target not between 1 and (case p_per when 'week' then 53 else 12 end) then
    raise exception 'Use up to 53 weeks or 12 months.';
  end if;
end;
$$;

-- Works out again how many weeks or months have reached the number of times.
create function private.count_periods(p_goal uuid) returns void
language sql security definer set search_path = '' as $$
  update public.goals go set progress = (
    select count(*) from public.goal_periods p where p.goal_id = go.id and p.count >= go.times
  ) where go.id = p_goal and go.per is not null;
$$;

-- The current week or month of a goal, and the one before if the game had started.
create function private.recent_periods(p_goal public.goals) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when p_goal.per is not null then (
    select jsonb_agg(jsonb_build_object('startsOn', s.starts_on, 'count', coalesce(p.count, 0)) order by s.starts_on desc)
    from (
      select private.period_start(p_goal.per) as starts_on
      union all
      select private.period_start(p_goal.per, now() - ('1 ' || p_goal.per)::interval)
      where private.period_start(p_goal.per) > (
        select min(g.created_at at time zone 'Asia/Kolkata')::date
        from public.group_members m join public.groups g on g.id = m.group_id
        where m.card_id = p_goal.card_id
      )
    ) s
    left join public.goal_periods p on p.goal_id = p_goal.id and p.starts_on = s.starts_on
  ) end;
$$;

-- Saves the count of this week or month, or of the one before it.
create function public.log_period(p_goal uuid, p_starts_on date, p_count integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  go public.goals := private.own_goal(p_goal);
begin
  if go.completed_at is not null then
    raise exception 'This goal is already done.';
  end if;
  if go.per is null then
    raise exception 'This goal does not count by week or month.';
  end if;
  if p_count is null or p_count not between 0 and 1000000 then
    raise exception 'Use a number between 0 and 1,000,000.';
  end if;
  if p_starts_on is null or not exists (
    select 1 from jsonb_array_elements(private.recent_periods(go)) s where (s ->> 'startsOn')::date = p_starts_on
  ) then
    raise exception 'You can only change this % and the one before it.', go.per;
  end if;
  insert into public.goal_periods (goal_id, starts_on, count) values (go.id, p_starts_on, p_count)
    on conflict (goal_id, starts_on) do update set count = excluded.count;
  perform private.count_periods(go.id);
end;
$$;

-- The functions below work as before, and also know about repeating counters. ----

create or replace function public.set_progress(p_goal uuid, p_progress integer) returns void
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
  if go.per is not null then
    raise exception 'This goal counts by %. Refresh the page and try again.', go.per;
  end if;
  if p_progress is null or p_progress not between 0 and 1000000 then
    raise exception 'Use a number between 0 and 1,000,000.';
  end if;
  update public.goals set progress = p_progress where id = go.id;
end;
$$;

drop function public.add_counter(uuid, integer);
create function public.add_counter(
  p_goal uuid, p_target integer, p_times integer default null, p_per text default null
) returns void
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
  perform private.check_counter(p_target, p_times, p_per);
  update public.goals set target = p_target, times = p_times, per = p_per where id = go.id;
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
  if (select count(*) from jsonb_array_elements(p_goals) e
      where (e ->> 'isPrivate')::boolean) > 2 then
    raise exception 'You can keep up to 2 goals private.';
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
  update public.cards set updated_at = now() where id = c.id;
end;
$$;

create or replace function private.settle_edit(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.edit_requests;
  c public.cards;
begin
  select * into r from public.edit_requests where id = p_request;
  select cards.* into c from public.cards
    join public.goals on goals.card_id = cards.id where goals.id = r.goal_id;
  if r.status <> 'pending' or exists (
    select 1 from private.card_voters(c.id) voter
    where not exists (
      select 1 from public.edit_votes v
      where v.request_id = r.id and v.voter_id = voter and v.approve
    )
  ) then
    return;
  end if;
  -- A count of weeks means nothing on a counter of another kind, so it starts again.
  delete from public.goal_periods where goal_id = r.goal_id and r.new_per is distinct from r.old_per;
  update public.goals set text = r.new_text, target = r.new_target, times = r.new_times, per = r.new_per,
      progress = case when r.new_per is distinct from r.old_per then 0 else progress end
    where id = r.goal_id;
  perform private.count_periods(r.goal_id);
  update public.edit_requests set status = 'approved', resolved_at = now() where id = r.id;
end;
$$;

drop function public.request_goal_edit(uuid, text, integer);
create function public.request_goal_edit(
  p_goal uuid, p_text text, p_target integer, p_times integer default null, p_per text default null
)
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
  perform private.require_active_card(c.id);
  if c.status <> 'locked' then
    raise exception 'This card is still a draft, so you can edit it directly.';
  end if;
  if go.completed_at is not null then
    raise exception 'This goal is already done, so it cannot be edited.';
  end if;
  if char_length(trim(coalesce(p_text, ''))) not between 1 and 120 then
    raise exception 'Use between 1 and 120 characters for the goal.';
  end if;
  perform private.check_counter(p_target, p_times, p_per);
  if trim(p_text) = go.text and (p_target, p_times, p_per) is not distinct from (go.target, go.times::integer, go.per) then
    raise exception 'Change the goal before asking for approval.';
  end if;
  insert into public.edit_requests (
      goal_id, old_text, new_text, old_target, new_target, old_times, new_times, old_per, new_per
    ) values (
      go.id, go.text, trim(p_text), go.target, p_target, go.times, p_times, go.per, p_per
    )
    on conflict (goal_id) where status = 'pending' do nothing
    returning id into new_id;
  if new_id is null then
    raise exception 'This goal already has an edit waiting for approval.';
  end if;
  perform private.settle_edit(new_id);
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
      'isPrivate', go.is_private,
      'oldText', case when go.is_private and c.user_id <> auth.uid() then null else r.old_text end,
      'newText', case when go.is_private and c.user_id <> auth.uid() then null else r.new_text end,
      'oldTarget', case when go.is_private and c.user_id <> auth.uid() then null else r.old_target end,
      'newTarget', case when go.is_private and c.user_id <> auth.uid() then null else r.new_target end,
      'oldTimes', case when go.is_private and c.user_id <> auth.uid() then null else r.old_times end,
      'newTimes', case when go.is_private and c.user_id <> auth.uid() then null else r.new_times end,
      'oldPer', case when go.is_private and c.user_id <> auth.uid() then null else r.old_per end,
      'newPer', case when go.is_private and c.user_id <> auth.uid() then null else r.new_per end,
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
        'isPrivate', go.is_private,
        'completedAt', go.completed_at,
        'text', case when mine or not go.is_private then go.text end,
        'target', case when mine or not go.is_private then go.target end,
        'progress', case when mine or not go.is_private then go.progress else 0 end,
        'times', case when mine or not go.is_private then go.times end,
        'per', case when mine or not go.is_private then go.per end,
        -- This week or month first, then the one before it.
        'periods', case when mine or not go.is_private then private.recent_periods(go) end,
        'note', case when mine or not go.is_private then go.note end,
        'photo', case when mine or not go.is_private then go.photo_path end,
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
        case when not go.is_private then concat_ws(',', go.text, go.target, go.progress, go.note, go.photo_path,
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

revoke all on function
  private.period_start(text, timestamptz), private.check_counter(integer, integer, text),
  private.count_periods(uuid), private.recent_periods(public.goals)
  from public, anon, authenticated;
revoke all on function
  public.log_period(uuid, date, integer), public.add_counter(uuid, integer, integer, text),
  public.request_goal_edit(uuid, text, integer, integer, text)
  from public, anon;
grant execute on function
  public.log_period(uuid, date, integer), public.add_counter(uuid, integer, integer, text),
  public.request_goal_edit(uuid, text, integer, integer, text)
  to authenticated;
