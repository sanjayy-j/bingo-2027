-- The final result of a game, available only after it has ended. Cards cannot
-- change after that, so the leaderboard read here is final.
create function public.group_results(p_group uuid) returns jsonb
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
revoke all on function public.group_results(uuid) from public, anon;
grant execute on function public.group_results(uuid) to authenticated;
