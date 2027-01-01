-- The activity feed, emoji reactions, and a short fingerprint that tells an open
-- page when something changed. The feed is read from the stored goals, so
-- undoing a goal also removes it from the feed.

create table public.reactions (
  card_id uuid not null references public.cards (id) on delete cascade,
  kind text not null check (kind in ('goal', 'line')),
  -- The square of a goal (0 to 24), or the number of a line (0 to 11).
  slot smallint not null check (slot between 0 and 24),
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('🎉', '🔥', '👏', '😂', '😮')),
  created_at timestamptz not null default now(),
  primary key (card_id, kind, slot, user_id, emoji)
);
create index reactions_user_idx on public.reactions (user_id);
alter table public.reactions enable row level security;
revoke all on public.reactions from public, anon, authenticated;

-- Everything that happened in a group, without deciding who may read the words.
create function private.events(p_group uuid)
returns table (card_id uuid, player_id uuid, kind text, slot integer, happened_at timestamptz, goal_id uuid)
language sql stable security definer set search_path = '' as $$
  select c.id, c.user_id, 'goal', go.position::integer, go.completed_at, go.id
  from public.cards c join public.goals go on go.card_id = c.id
  where c.group_id = p_group and go.completed_at is not null
  union all
  select c.id, c.user_id, 'line', l.line, l.finished_at, null
  from public.cards c cross join lateral private.card_lines(c.id) l
  where c.group_id = p_group and l.finished_at is not null
  union all
  select c.id, c.user_id, 'card', 0, c.locked_at, null
  from public.cards c where c.group_id = p_group and c.status = 'locked';
$$;

create function public.group_activity(p_group uuid, p_limit integer default 50) returns jsonb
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

-- Adds a reaction, or takes it back if it is already there.
create function public.react(p_card uuid, p_kind text, p_slot integer, p_emoji text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  c public.cards;
begin
  select * into c from public.cards where id = p_card;
  if c.id is null or not private.is_member(c.group_id) then
    raise exception 'This does not exist, or you are not in its group.' using errcode = '42501';
  end if;
  if p_emoji is null or p_emoji not in ('🎉', '🔥', '👏', '😂', '😮') then
    raise exception 'Choose one of the five reactions.';
  end if;
  if p_kind is null or p_kind not in ('goal', 'line') or not exists (
    select 1 from private.events(c.group_id) e
    where e.card_id = c.id and e.kind = p_kind and e.slot = p_slot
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

-- As before, and reactions to the goal and its lines go too.
create or replace function private.reopen_goal(p_goal uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.reactions r using public.goals go
    where go.id = p_goal and r.card_id = go.card_id and (
      (r.kind = 'goal' and r.slot = go.position)
      or (r.kind = 'line' and r.slot in (select line from private.lines() where go.position = any (squares)))
    );
  update public.goals set completed_at = null, note = null, photo_path = null where id = p_goal;
  update public.challenges set status = 'withdrawn', resolved_at = now()
    where goal_id = p_goal and status = 'open';
end;
$$;

-- Changes whenever a page about this group would look different. Drafts are left
-- out, and so is anything a friend may not see about a private goal.
create function public.group_version(p_group uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  g public.groups := private.require_group(p_group);
begin
  return md5(concat_ws('|',
    g.name, g.lock_deadline, g.ends_at, now() > g.ends_at,
    (select string_agg(concat_ws(',', p.id, p.display_name, c.status), ';' order by p.id)
     from public.group_members m
     join public.profiles p on p.id = m.user_id
     left join public.cards c on c.group_id = m.group_id and c.user_id = m.user_id
     where m.group_id = g.id),
    (select string_agg(concat_ws(',', go.id, go.completed_at,
        case when not go.is_private then concat_ws(',', go.text, go.target, go.progress, go.note, go.photo_path) end
      ), ';' order by go.id)
     from public.goals go join public.cards c on c.id = go.card_id
     where c.group_id = g.id and c.status = 'locked'),
    (select string_agg(concat_ws(',', r.id, r.status,
        (select count(*) from public.edit_votes v where v.request_id = r.id)), ';' order by r.id)
     from public.edit_requests r
     join public.goals go on go.id = r.goal_id
     join public.cards c on c.id = go.card_id
     where c.group_id = g.id),
    (select string_agg(concat_ws(',', ch.id, ch.status,
        (select string_agg(concat(v.voter_id, v.accept), '' order by v.voter_id)
         from public.challenge_votes v where v.challenge_id = ch.id)), ';' order by ch.id)
     from public.challenges ch
     join public.goals go on go.id = ch.goal_id
     join public.cards c on c.id = go.card_id
     where c.group_id = g.id),
    (select string_agg(concat_ws(',', r.card_id, r.kind, r.slot, r.user_id, r.emoji), ';'
        order by r.card_id, r.kind, r.slot, r.user_id, r.emoji)
     from public.reactions r join public.cards c on c.id = r.card_id
     where c.group_id = g.id)
  ));
end;
$$;

revoke all on function private.events(uuid) from public, anon, authenticated;
revoke all on function
  public.group_activity(uuid, integer), public.react(uuid, text, integer, text),
  public.group_version(uuid)
  from public, anon;
grant execute on function
  public.group_activity(uuid, integer), public.react(uuid, text, integer, text),
  public.group_version(uuid)
  to authenticated;
