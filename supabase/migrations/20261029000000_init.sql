-- Bunk3d waitlist schema.
-- All access goes through the Edge Functions (service role). anon/authenticated get nothing,
-- except column-level SELECT on colleges.name for the college autocomplete.

------------------------------------------------------------------------------------------
-- Helpers
------------------------------------------------------------------------------------------

-- Collapse a college name for matching: "R.V. College of Engineering" and "rv college of engineering" agree.
-- Strips whitespace and common punctuation only, so non-latin names still keep their letters.
create or replace function public.norm_name(t text) returns text
language sql immutable parallel safe as $$
  select regexp_replace(lower(coalesce(t, '')), '[\s.\-_,''’"()&/]+', '', 'g')
$$;

------------------------------------------------------------------------------------------
-- Tables
------------------------------------------------------------------------------------------

-- Starts empty. A college is created the first time a student from it verifies (see complete_verification).
create table public.colleges (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  city text,
  aliases text[] not null default '{}',
  email_domains text[] not null default '{}'   -- lowercase, no "@", e.g. {'rvce.edu.in'}
);

create table public.signups (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 40),
  contact_type text not null check (contact_type in ('phone', 'email')),
  contact text not null,                       -- normalised: E.164 phone or lowercased email
  college_id uuid references public.colleges(id),
  college_raw text not null check (char_length(college_raw) between 1 and 70),  -- what they typed
  grad_year smallint check (grad_year between 2026 and 2035),
  age smallint not null check (age between 18 and 99),  -- self-declared; under-18s are rejected up front
  spot smallint check (spot between 0 and 3),  -- quiz answers (indexes into the answer lists in src/state.ts)
  role smallint check (role between 0 and 3),
  deadline smallint check (deadline between 0 and 3),
  fest smallint check (fest between 0 and 3),
  bunk_time numeric(5,1) check (bunk_time >= 0),
  catches smallint check (catches >= 0),
  skipped_game boolean not null default false,
  ref_code text not null check (ref_code ~ '^[A-Z0-9]{4,12}$'),
  referred_by text,
  consent_at timestamptz not null,
  consent_version text not null,
  verified boolean not null default false,
  verified_at timestamptz,
  flagged boolean not null default false,
  ip_hash text,
  user_agent text,
  constraint signups_contact_key unique (contact),
  constraint signups_ref_code_key unique (ref_code),
  constraint signups_referred_by_fkey foreign key (referred_by) references public.signups(ref_code)
);

create unique index colleges_name_norm_key on public.colleges (public.norm_name(name));

create index signups_created_at_idx on public.signups (created_at);
create index signups_ip_hash_created_at_idx on public.signups (ip_hash, created_at) where ip_hash is not null;
create index signups_college_id_idx on public.signups (college_id);

-- Owner-controlled switches. require_verified (default true): only OTP-verified sign-ups count toward the 500.
create table public.settings (key text primary key, value jsonb not null);
insert into public.settings (key, value) values ('require_verified', 'true'::jsonb);

------------------------------------------------------------------------------------------
-- College matching
------------------------------------------------------------------------------------------

-- Typed name -> colleges.id via name or alias; falls back to the sign-up's college email domain.
-- Returns null when nothing matches (the sign-up still counts, under its raw name).
create or replace function public.match_college(raw text, email_domain text default null) returns uuid
language sql stable as $$
  select id from (
    select c.id, 0 as pri, c.name from public.colleges c
      where public.norm_name(c.name) = public.norm_name(raw)
         or exists (select 1 from unnest(c.aliases) a where public.norm_name(a) = public.norm_name(raw))
    union all
    select c.id, 1, c.name from public.colleges c
      where email_domain is not null and lower(email_domain) = any (c.email_domains)
  ) m
  order by pri, name
  limit 1
$$;

-- Called after the OTP checks out. Atomically: find the sign-up, attach (or create) its college,
-- mark it verified. Returns null if there is no such sign-up. was_verified tells the caller if this
-- contact had already been through verification before (a returning person, not a new one).
create or replace function public.complete_verification(p_contact text)
returns table (ref_code text, college_id uuid, college_raw text, college_name text, was_verified boolean)
language plpgsql as $$
declare r public.signups; cid uuid; cname text;
begin
  select * into r from public.signups where contact = p_contact for update;
  if not found then return; end if;
  cid := r.college_id;
  if cid is null then cid := public.match_college(r.college_raw, case when r.contact_type = 'email' then split_part(r.contact, '@', 2) end); end if;
  if cid is null then
    insert into public.colleges (name) values (r.college_raw)
      on conflict do nothing returning id into cid;
    if cid is null then cid := public.match_college(r.college_raw, null); end if;  -- lost a race: someone just added it
  end if;
  select c.name into cname from public.colleges c where c.id = cid;
  update public.signups s set college_id = cid, verified = true, verified_at = coalesce(s.verified_at, now()) where s.id = r.id;
  return query select r.ref_code, cid, r.college_raw, cname, r.verified;
end $$;

------------------------------------------------------------------------------------------
-- The 500 race. Calendar month in IST, flagged rows excluded.
------------------------------------------------------------------------------------------

create view public.leaderboard_current_month as
with month as (
  select (date_trunc('month', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata' as starts_at,
         (date_trunc('month', now() at time zone 'Asia/Kolkata') + interval '1 month') at time zone 'Asia/Kolkata' as ends_at
), counted as (
  select coalesce(s.college_id::text, 'raw:' || public.norm_name(s.college_raw)) as college_key,
         s.college_id, s.college_raw
  from public.signups s, month m
  where s.created_at >= m.starts_at and s.created_at < m.ends_at
    and not s.flagged
    and (s.verified or not coalesce((select (value)::boolean from public.settings where key = 'require_verified'), false))
), grouped as (
  select c.college_key,
         coalesce(max(col.name), mode() within group (order by c.college_raw)) as college,
         count(*)::int as count
  from counted c
  left join public.colleges col on col.id = c.college_id
  group by c.college_key
)
select college_key, college, count, (rank() over (order by count desc))::int as rank
from grouped;

-- One college's standing this month (null row if it has no counted sign-ups yet).
create or replace function public.college_standing(p_college_id uuid, p_raw text)
returns table (college text, count int, rank int)
language sql stable as $$
  select l.college, l.count, l.rank from public.leaderboard_current_month l
  where l.college_key = coalesce(p_college_id::text, 'raw:' || public.norm_name(p_raw))
$$;

------------------------------------------------------------------------------------------
-- Admin helpers (run from the SQL editor / service role)
------------------------------------------------------------------------------------------

-- Typed names that didn't match a college, biggest first: candidates for new colleges/aliases.
create view public.unmatched_colleges as
select public.norm_name(college_raw) as key, mode() within group (order by college_raw) as typed_as, count(*)::int as signups
from public.signups where college_id is null
group by 1 order by 3 desc;

-- After adding a college/alias, attach the sign-ups that were counted under the raw name.
create or replace function public.rematch_signups() returns int
language sql as $$
  with u as (
    update public.signups s set college_id = public.match_college(s.college_raw, split_part(s.contact, '@', 2))
    where s.college_id is null and public.match_college(s.college_raw, split_part(s.contact, '@', 2)) is not null
    returning 1
  ) select count(*)::int from u
$$;

------------------------------------------------------------------------------------------
-- Row Level Security: no public reads on signups; inserts only via the Edge Function.
------------------------------------------------------------------------------------------

alter table public.colleges enable row level security;
alter table public.signups enable row level security;
alter table public.settings enable row level security;

create policy colleges_public_read on public.colleges for select to anon, authenticated using (true);

revoke all on public.colleges, public.signups, public.settings from anon, authenticated;
revoke all on public.leaderboard_current_month, public.unmatched_colleges from anon, authenticated;
grant select (name) on public.colleges to anon, authenticated;

revoke execute on function public.match_college(text, text), public.college_standing(uuid, text), public.rematch_signups(), public.complete_verification(text) from public, anon, authenticated;
grant execute on function public.match_college(text, text), public.college_standing(uuid, text), public.rematch_signups(), public.complete_verification(text) to service_role;
