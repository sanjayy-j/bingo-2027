-- Every card has the same difficulty on the same square, so nobody can arrange
-- a line without a hard goal. The website keeps a copy in src/lib/game/card.ts.

create function private.square_difficulty(p_position integer) returns integer
language sql immutable set search_path = '' as $$
  select (array[
    3, 4, 3, 2, 1,
    3, 2, 1, 3, 4,
    1, 3, 5, 3, 2,
    4, 3, 2, 1, 3,
    2, 1, 3, 4, 3
  ])[p_position + 1];
$$;
revoke all on function private.square_difficulty(integer) from public, anon, authenticated;

create or replace function public.save_card(p_group uuid, p_goals jsonb) returns void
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
