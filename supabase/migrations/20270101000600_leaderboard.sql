-- The ranking, worked out from stored goals every time it is read.
-- Order: most lines, then the highest total difficulty of finished goals, then
-- whoever reached their current number of lines first. Equal players share a
-- place, and only locked cards are ranked.
create function public.leaderboard(p_group uuid) returns jsonb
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
      left join public.cards c on c.group_id = m.group_id and c.user_id = m.user_id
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
revoke all on function public.leaderboard(uuid) from public, anon;
grant execute on function public.leaderboard(uuid) to authenticated;
