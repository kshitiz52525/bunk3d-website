-- Deletion requests: someone whose invite link was used could not be deleted (foreign key).
-- Deleting them now just clears referred_by on the people they invited.
alter table public.signups
  drop constraint signups_referred_by_fkey,
  add constraint signups_referred_by_fkey foreign key (referred_by) references public.signups(ref_code) on delete set null;
