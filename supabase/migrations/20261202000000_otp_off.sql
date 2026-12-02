-- OTP verification is switched off for now: every unflagged sign-up counts toward the 500.
-- To bring it back, set require_verified to true and restore the OTP step in the signup function and form.
update public.settings set value = 'false'::jsonb where key = 'require_verified';

-- Attach (or create) the college for a new sign-up. Same matching as complete_verification,
-- but the row stays verified = false, so unverified sign-ups remain distinguishable later.
create or replace function public.register_signup(p_contact text)
returns table (ref_code text, college_id uuid, college_raw text, college_name text)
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
    if cid is null then cid := public.match_college(r.college_raw, null); end if;
  end if;
  select c.name into cname from public.colleges c where c.id = cid;
  update public.signups s set college_id = cid where s.id = r.id;
  return query select r.ref_code, cid, r.college_raw, cname;
end $$;

revoke execute on function public.register_signup(text) from public, anon, authenticated;
grant execute on function public.register_signup(text) to service_role;
