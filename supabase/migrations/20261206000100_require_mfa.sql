-- Two-step verification is enforced by the database, not only by the app's screens:
-- a user who has turned it on gets no access to any business with a password-only
-- session (aal1), even when calling the API directly.

create or replace function public.mfa_ok()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      )
$$;
revoke all on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

-- Every policy and every write function goes through member_role, so checking here covers them all.
create or replace function public.member_role(p_business uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select m.role from public.business_members m
  where m.business_id = p_business and m.user_id = auth.uid() and public.mfa_ok()
$$;

-- create_business does not call member_role; check it there too.
create or replace function public.create_business(p_id uuid, p_name text, p_data jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  if auth.uid() is null or not public.mfa_ok() then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if (select count(*) from public.business_members where user_id = auth.uid() and role = 'owner') >= 25 then
    raise exception 'Too many businesses on one account' using errcode = '54000';
  end if;
  insert into public.businesses (id, name, data, created_by, updated_by)
  values (v_id, p_name, p_data, auth.uid(), auth.uid());
  insert into public.business_members (business_id, user_id, role, added_by)
  values (v_id, auth.uid(), 'owner', auth.uid());
  insert into public.audit_log (business_id, user_id, action) values (v_id, auth.uid(), 'business.create');
  return v_id;
end $$;
