-- One card can be used in several groups. A goal is then finished once and counts
-- in all of them. Every membership now points to a card, instead of every card
-- pointing to one group.

alter table public.cards add constraint cards_id_user_id_key unique (id, user_id);
alter table public.group_members
  add column card_id uuid,
  -- Both columns together, so a membership can only point to the player's own card.
  add constraint group_members_card_fkey foreign key (card_id, user_id)
    references public.cards (id, user_id) on delete set null (card_id);
create index group_members_card_idx on public.group_members (card_id);

update public.group_members m set card_id = c.id
  from public.cards c where c.group_id = m.group_id and c.user_id = m.user_id;

-- A challenge is settled by the group where it was made.
alter table public.challenges
  add column group_id uuid references public.groups (id) on delete cascade;
update public.challenges ch set group_id = c.group_id
  from public.goals go join public.cards c on c.id = go.card_id where go.id = ch.goal_id;
alter table public.challenges alter column group_id set not null;
drop index public.one_open_challenge_per_goal;
create unique index one_open_challenge_per_goal_and_group
  on public.challenges (goal_id, group_id) where status = 'open';
create index challenges_group_idx on public.challenges (group_id);

-- Helpers ---------------------------------------------------------------------

create function private.uses_card(p_group uuid, p_card uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members where group_id = p_group and card_id = p_card
  );
$$;

-- Whether the caller is in any group that uses this card.
create function private.can_see_card(p_card uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.group_members owner
    join public.group_members mine using (group_id)
    where owner.card_id = p_card and mine.user_id = (select auth.uid())
  );
$$;

-- Everyone except the owner, in every group that uses the card, once each.
create function private.card_voters(p_card uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct other.user_id
  from public.group_members owner
  join public.group_members other using (group_id)
  where owner.card_id = p_card and other.user_id <> owner.user_id;
$$;

create function private.card_groups(p_card uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) order by m.joined_at, g.id), '[]'::jsonb)
  from public.group_members m join public.groups g on g.id = m.group_id
  where m.card_id = p_card;
$$;

-- A card stops changing as soon as one of its games has ended, so that game's
-- result stays final.
create function private.require_active_card(p_card uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_members where card_id = p_card) or exists (
    select 1 from public.group_members m join public.groups g on g.id = m.group_id
    where m.card_id = p_card and now() > g.ends_at
  ) then
    raise exception 'The game has ended, so cards can no longer change.';
  end if;
end;
$$;

drop policy "Read card status in own groups" on public.cards;
create policy "Read card status in own groups" on public.cards
  for select to authenticated using (private.can_see_card(id));
-- Also drops the rule that allowed only one group per card.
alter table public.cards drop column group_id;
alter table public.cards
  add constraint cards_user_id_fkey foreign key (user_id) references public.profiles (id) on delete cascade;
create index cards_user_idx on public.cards (user_id);

-- Sharing ---------------------------------------------------------------------

-- Every card of the caller, with the groups that use it.
create function public.my_cards() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'status', c.status,
    'goals', (select count(*) from public.goals go where go.card_id = c.id),
    'goalsDone', (select count(*) from public.goals go where go.card_id = c.id and go.completed_at is not null),
    'lines', (select count(*) from private.card_lines(c.id) where done = 5),
    'groups', private.card_groups(c.id),
    'isOver', exists (
      select 1 from public.group_members m join public.groups g on g.id = m.group_id
      where m.card_id = c.id and now() > g.ends_at
    )
  ) order by (select min(joined_at) from public.group_members m where m.card_id = c.id), c.id), '[]'::jsonb)
  from public.cards c
  where c.user_id = (select auth.uid())
    and exists (select 1 from public.group_members m where m.card_id = c.id);
$$;

-- Uses one of the caller's cards in another group, in place of a draft there.
create function public.use_card(p_group uuid, p_card uuid) returns void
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
  update public.group_members set card_id = c.id where group_id = g.id and user_id = me;
  delete from public.cards where id = old_card
    and not exists (select 1 from public.group_members where card_id = old_card);
end;
$$;

-- Gives this group its own copy of a shared draft, so the two can differ.
create function public.separate_card(p_group uuid) returns void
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
  insert into public.goals (card_id, text, difficulty, position, target, is_private)
    select copy, text, difficulty, position, target, is_private from public.goals where card_id = c.id;
  update public.group_members set card_id = copy where group_id = p_group and user_id = me;
end;
$$;

-- Where the photos of one of the caller's goals may be stored.
create function public.proof_folders(p_goal uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(concat(m.group_id, '/', go.id)), '[]'::jsonb)
  from public.goals go
  join public.cards c on c.id = go.card_id
  join public.group_members m on m.card_id = c.id
  where go.id = p_goal and c.user_id = (select auth.uid());
$$;

-- The functions below work as before, but look cards up through memberships. -----

create or replace function public.my_groups() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id,
    'name', g.name,
    'memberCount', (select count(*) from public.group_members x where x.group_id = g.id),
    'cardStatus', coalesce(c.status, 'none')
  ) order by m.joined_at), '[]'::jsonb)
  from public.group_members m
  join public.groups g on g.id = m.group_id
  left join public.cards c on c.id = m.card_id
  where m.user_id = (select auth.uid());
$$;

create or replace function public.group_overview(p_group uuid) returns jsonb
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
      where private.uses_card(g.id, c.id) and r.status = 'pending' and c.user_id <> auth.uid()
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
      left join public.cards c on c.id = m.card_id
      where m.group_id = g.id
    )
  );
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

  delete from public.goals where card_id = c.id;
  insert into public.goals (card_id, text, difficulty, position, target, is_private)
  select c.id, trim(e ->> 'text'), (e ->> 'difficulty')::smallint,
    (e ->> 'position')::smallint, (e ->> 'target')::integer,
    coalesce((e ->> 'isPrivate')::boolean, false)
  from jsonb_array_elements(p_goals) e;
  update public.cards set updated_at = now() where id = c.id;
end;
$$;

create or replace function public.lock_card(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  g public.groups := private.require_active_group(p_group);
  c public.cards;
  late_group text;
begin
  select * into c from public.cards where id = (
    select card_id from public.group_members where group_id = g.id and user_id = me
  ) for update;
  if c.id is null then
    raise exception 'Add your 25 goals before locking the card.';
  end if;
  if c.status = 'locked' then
    raise exception 'This card is already locked.';
  end if;
  perform private.require_active_card(c.id);
  select other.name into late_group
    from public.group_members m join public.groups other on other.id = m.group_id
    where m.card_id = c.id and now() > other.lock_deadline
    order by other.id = g.id desc limit 1;
  if late_group is not null then
    raise exception 'The locking deadline has passed in %. Ask the person who made the group to extend it.', late_group;
  end if;
  -- Squares are unique on a card, so 25 matching goals fill the whole layout.
  -- Drafts saved before the layout was fixed are caught here too.
  if (select count(*) from public.goals go
      where go.card_id = c.id
        and go.difficulty = private.square_difficulty(go.position)) <> 25 then
    raise exception 'Fill all 25 squares with goals of the right difficulty before locking the card.';
  end if;
  update public.cards set status = 'locked', locked_at = now(), updated_at = now()
    where id = c.id;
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
  update public.goals set text = r.new_text, target = r.new_target where id = r.goal_id;
  update public.edit_requests set status = 'approved', resolved_at = now() where id = r.id;
end;
$$;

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

create or replace function public.vote_on_edit(p_request uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  r public.edit_requests;
  c public.cards;
begin
  select * into r from public.edit_requests where id = p_request for update;
  select cards.* into c from public.cards
    join public.goals on goals.card_id = cards.id where goals.id = r.goal_id;
  if c.id is null or not private.can_see_card(c.id) then
    raise exception 'This request does not exist, or you are not in its group.'
      using errcode = '42501';
  end if;
  perform private.require_active_card(c.id);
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

create or replace function private.own_goal(p_goal uuid) returns public.goals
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
  perform private.require_active_card(c.id);
  if c.status <> 'locked' then
    raise exception 'Lock your card first.';
  end if;
  return go;
end;
$$;

create or replace function private.proof_goal(p_name text) returns table (
  goal_id uuid, group_id uuid, owner_id uuid, photo_path text, is_private boolean, is_open boolean
)
language sql stable security definer set search_path = '' as $$
  select go.id, g.id, c.user_id, go.photo_path, go.is_private,
    c.status = 'locked' and now() <= g.ends_at
  from public.goals go
  join public.cards c on c.id = go.card_id
  join public.group_members m on m.card_id = c.id
  join public.groups g on g.id = m.group_id
  where p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and go.id::text = split_part(p_name, '/', 2)
    and g.id::text = split_part(p_name, '/', 1);
$$;

-- A photo is stored under one group, but every group that uses the card may see it.
create or replace function private.can_see_proof(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.proof_goal(p_name)
    where owner_id = (select auth.uid())
      or (photo_path = p_name and not is_private and private.can_see_card((select card_id from public.goals where id = goal_id)))
  );
$$;

create or replace function private.settle_challenge(p_challenge uuid) returns void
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
  join public.group_members m on m.group_id = ch.group_id and m.user_id <> c.user_id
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

drop function public.challenge_goal(uuid, text);
create function public.challenge_goal(p_goal uuid, p_reason text, p_group uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  clean_reason text := nullif(btrim(p_reason, E' \t\r\n'), '');
  go public.goals;
  c public.cards;
  in_group uuid;
  new_id uuid;
begin
  select * into go from public.goals where id = p_goal for update;
  select * into c from public.cards where id = go.card_id;
  -- The group where the challenger is looking at the card. Older pages do not send it.
  select m.group_id into in_group from public.group_members m
    where m.card_id = c.id and private.is_member(m.group_id)
      and m.group_id = coalesce(p_group, m.group_id)
    order by m.joined_at limit 1;
  if in_group is null then
    raise exception 'This goal does not exist, or you are not in its group.' using errcode = '42501';
  end if;
  perform private.require_active_card(c.id);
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
    where goal_id = go.id and group_id = in_group and completed_at = go.completed_at and status = 'accepted'
  ) then
    raise exception 'Your group has already accepted this goal.';
  end if;
  insert into public.challenges (goal_id, group_id, challenger_id, completed_at, reason)
    values (go.id, in_group, me, go.completed_at, clean_reason)
    on conflict (goal_id, group_id) where status = 'open' do nothing
    returning id into new_id;
  if new_id is null then
    raise exception 'This goal has already been challenged.';
  end if;
  insert into public.challenge_votes (challenge_id, voter_id, accept) values (new_id, me, false);
  perform private.settle_challenge(new_id);
end;
$$;

create or replace function private.open_challenge(p_challenge uuid) returns public.challenges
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
  if c.id is null or not private.is_member(ch.group_id) then
    raise exception 'This challenge does not exist, or you are not in its group.' using errcode = '42501';
  end if;
  perform private.require_active_card(c.id);
  if ch.status <> 'open' then
    raise exception 'This challenge has already been settled.';
  end if;
  return ch;
end;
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

create or replace function public.leaderboard(p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
begin
  return (
    with scores as (
      select p.id, p.display_name, m.joined_at, coalesce(c.status, 'none') as status,
        l.lines, l.one_away, l.reached_at, d.goals_done, d.difficulty
      from public.group_members m
      join public.profiles p on p.id = m.user_id
      left join public.cards c on c.id = m.card_id
      cross join lateral (
        select count(*) filter (where done = 5) as lines,
          count(*) filter (where done = 4) as one_away,
          max(finished_at) as reached_at
        from private.card_lines(c.id)
      ) l
      cross join lateral (
        select count(*) as goals_done, coalesce(sum(go.difficulty), 0) as difficulty
        from public.goals go where go.card_id = c.id and go.completed_at is not null
      ) d
      where m.group_id = g.id
    ), ranked as (
      select *, rank() over (
        partition by status = 'locked'
        order by lines desc, difficulty desc, reached_at nulls last
      ) as place
      from scores
    )
    select jsonb_agg(jsonb_build_object(
      'id', id,
      'displayName', display_name,
      'isMe', id = auth.uid(),
      'cardStatus', status,
      'place', case when status = 'locked' then place end,
      'lines', lines,
      'oneAway', one_away,
      'goalsDone', goals_done,
      'difficulty', difficulty
    ) order by status = 'locked' desc, place, joined_at, id)
    from ranked
  );
end;
$$;

create or replace function private.events(p_group uuid)
returns table (card_id uuid, player_id uuid, kind text, slot integer, happened_at timestamptz, goal_id uuid)
language sql stable security definer set search_path = '' as $$
  select c.id, c.user_id, 'goal', go.position::integer, go.completed_at, go.id
  from public.group_members m
  join public.cards c on c.id = m.card_id
  join public.goals go on go.card_id = c.id
  where m.group_id = p_group and go.completed_at is not null
  union all
  select c.id, c.user_id, 'line', l.line, l.finished_at, null
  from public.group_members m
  join public.cards c on c.id = m.card_id
  cross join lateral private.card_lines(c.id) l
  where m.group_id = p_group and l.finished_at is not null
  union all
  select c.id, c.user_id, 'card', 0, c.locked_at, null
  from public.group_members m join public.cards c on c.id = m.card_id
  where m.group_id = p_group and c.status = 'locked';
$$;

-- Counts only reactions from people in this group.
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
      'isPrivate', coalesce(go.is_private, false),
      'text', case when not go.is_private or e.player_id = auth.uid() then go.text end,
      'note', case when not go.is_private or e.player_id = auth.uid() then go.note end,
      'photo', case when not go.is_private or e.player_id = auth.uid() then go.photo_path end,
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

create or replace function public.react(p_card uuid, p_kind text, p_slot integer, p_emoji text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  c public.cards;
begin
  select * into c from public.cards where id = p_card;
  if c.id is null or not private.can_see_card(c.id) then
    raise exception 'This does not exist, or you are not in its group.' using errcode = '42501';
  end if;
  if p_emoji is null or p_emoji not in ('🎉', '🔥', '👏', '😂', '😮') then
    raise exception 'Choose one of the five reactions.';
  end if;
  if p_kind is null or p_kind not in ('goal', 'line') or not exists (
    select 1 from public.group_members m cross join lateral private.events(m.group_id) e
    where m.card_id = c.id and e.card_id = c.id and e.kind = p_kind and e.slot = p_slot
  ) then
    raise exception 'This no longer counts, so you cannot react to it.';
  end if;
  delete from public.reactions
    where card_id = c.id and kind = p_kind and slot = p_slot and user_id = me and emoji = p_emoji;
  if not found then
    insert into public.reactions (card_id, kind, slot, user_id, emoji)
      values (c.id, p_kind, p_slot, me, p_emoji)
      on conflict do nothing;
  end if;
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
        case when not go.is_private then concat_ws(',', go.text, go.target, go.progress, go.note, go.photo_path) end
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
        'text', case when not go.is_private or m.player_id = auth.uid() then go.text end,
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
  private.uses_card(uuid, uuid), private.card_voters(uuid), private.card_groups(uuid),
  private.require_active_card(uuid)
  from public, anon, authenticated;
revoke all on function private.can_see_card(uuid) from public, anon;
grant execute on function private.can_see_card(uuid) to authenticated;
revoke all on function
  public.my_cards(), public.use_card(uuid, uuid), public.separate_card(uuid),
  public.proof_folders(uuid), public.challenge_goal(uuid, text, uuid)
  from public, anon;
grant execute on function
  public.my_cards(), public.use_card(uuid, uuid), public.separate_card(uuid),
  public.proof_folders(uuid), public.challenge_goal(uuid, text, uuid)
  to authenticated;
