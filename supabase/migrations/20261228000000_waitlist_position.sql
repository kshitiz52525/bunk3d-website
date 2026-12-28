-- Waitlist position and the referral reward: every counted friend who joins with your code moves you up to 5 spots.
-- Same counting rules as the 500 race (flagged rows out, require_verified respected), but across all months.
-- Returns no row for an unknown or uncounted code. Exposes no personal data, only two numbers.
create or replace function public.waitlist_position(p_ref_code text)
returns table ("position" int, invites int)
language sql stable as $$
  with counted as (
    select s.id, s.created_at, s.ref_code, s.referred_by from public.signups s
    where not s.flagged
      and (s.verified or not coalesce((select (value)::boolean from public.settings where key = 'require_verified'), false))
  ), inv as (
    select c.referred_by as code, count(*)::int as n from counted c where c.referred_by is not null group by 1
  ), scored as (
    select c.ref_code, c.created_at, c.id, coalesce(i.n, 0) as n,
           row_number() over (order by c.created_at, c.id) - 5 * coalesce(i.n, 0) as score
    from counted c left join inv i on i.code = c.ref_code
  ), ranked as (
    select r.ref_code, r.n, (row_number() over (order by r.score, r.n desc, r.created_at, r.id))::int as pos from scored r
  )
  select ranked.pos, ranked.n from ranked where ranked.ref_code = upper(p_ref_code)
$$;

revoke execute on function public.waitlist_position(text) from public, anon, authenticated;
grant execute on function public.waitlist_position(text) to service_role;
