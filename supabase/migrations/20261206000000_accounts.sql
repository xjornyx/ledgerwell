-- Ledgerwell cloud schema.
--
-- Security model
--   * Every table has row-level security (RLS) on. With no matching policy, a row is invisible.
--   * Anonymous (logged-out) visitors have no access to any table or function here.
--   * A user can only see a business they are a member of. Roles:
--       owner  – everything, including deleting the business and managing members
--       admin  – edit books and manage members (cannot remove or create owners)
--       editor – edit books
--       viewer – read only
--   * Writes go through functions that check the role again and keep an audit trail.
--     Clients cannot write to the tables directly, so they cannot forge who changed what.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables

create table public.businesses (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 200),
  data        jsonb not null check (jsonb_typeof(data) = 'object'),
  version     integer not null default 1,
  created_by  uuid not null references auth.users (id) on delete restrict,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  -- One company's books, including logos and attachments, must stay under 40 MB.
  constraint businesses_data_size check (octet_length(data::text) < 40 * 1024 * 1024)
);

create table public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  added_by    uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index business_members_user_idx on public.business_members (user_id);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id     uuid references auth.users (id) on delete set null,
  action      text not null,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_business_idx on public.audit_log (business_id, created_at desc);

alter table public.businesses       enable row level security;
alter table public.business_members enable row level security;
alter table public.audit_log        enable row level security;
alter table public.businesses       force row level security;
alter table public.business_members force row level security;
alter table public.audit_log        force row level security;

-- Nobody but the functions below may write; logged-in users may only read (filtered by RLS).
revoke all on public.businesses, public.business_members, public.audit_log from anon, authenticated, public;
grant select on public.businesses, public.business_members, public.audit_log to authenticated;

-- ---------------------------------------------------------------- helpers

-- The caller's role in a business, or null. SECURITY DEFINER so policies can use it
-- without recursing into business_members' own policy.
create or replace function public.member_role(p_business uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select m.role from public.business_members m
  where m.business_id = p_business and m.user_id = auth.uid()
$$;
revoke all on function public.member_role(uuid) from public, anon;
grant execute on function public.member_role(uuid) to authenticated;

create or replace function public.require_role(p_business uuid, p_roles text[])
returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare r text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  r := public.member_role(p_business);
  if r is null or not (r = any (p_roles)) then
    raise exception 'You do not have permission to do this' using errcode = '42501';
  end if;
  return r;
end $$;
revoke all on function public.require_role(uuid, text[]) from public, anon, authenticated;

-- ---------------------------------------------------------------- read policies

create policy "members read their businesses" on public.businesses
  for select to authenticated using (public.member_role(id) is not null);

create policy "members see who else is a member" on public.business_members
  for select to authenticated using (public.member_role(business_id) is not null);

create policy "owners and admins read the audit log" on public.audit_log
  for select to authenticated using (public.member_role(business_id) in ('owner', 'admin'));

-- ---------------------------------------------------------------- write functions

create or replace function public.create_business(p_id uuid, p_name text, p_data jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  if auth.uid() is null then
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

-- Saves the books only if nobody else saved since the caller loaded them
-- (p_expected_version). Returns the new version; raises 40001 on a conflict.
create or replace function public.save_business(p_id uuid, p_data jsonb, p_expected_version integer)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare v integer;
begin
  perform public.require_role(p_id, array['owner', 'admin', 'editor']);
  update public.businesses
     set data = p_data,
         name = coalesce(nullif(left(p_data #>> '{settings,name}', 200), ''), name),
         version = version + 1,
         updated_by = auth.uid(),
         updated_at = now()
   where id = p_id and version = p_expected_version
  returning version into v;
  if v is null then
    raise exception 'These books were changed on another device. Reload to get the latest.' using errcode = '40001';
  end if;
  insert into public.audit_log (business_id, user_id, action, detail)
  values (p_id, auth.uid(), 'business.save', jsonb_build_object('version', v));
  return v;
end $$;

create or replace function public.delete_business(p_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_role(p_id, array['owner']);
  delete from public.businesses where id = p_id;
end $$;

-- Adds an existing Ledgerwell user to a business, or changes their role.
create or replace function public.set_member(p_business uuid, p_email text, p_role text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  me text;
  target uuid;
  current_role_of_target text;
begin
  me := public.require_role(p_business, array['owner', 'admin']);
  if p_role not in ('owner', 'admin', 'editor', 'viewer') then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  if p_role = 'owner' and me <> 'owner' then
    raise exception 'Only an owner can make someone an owner' using errcode = '42501';
  end if;
  select id into target from auth.users where lower(email) = lower(trim(p_email)) and email_confirmed_at is not null;
  if target is null then
    raise exception 'No verified Ledgerwell account uses that email. Ask them to sign up first.' using errcode = 'P0002';
  end if;
  select role into current_role_of_target from public.business_members where business_id = p_business and user_id = target;
  if current_role_of_target = 'owner' and me <> 'owner' then
    raise exception 'Only an owner can change another owner' using errcode = '42501';
  end if;
  if current_role_of_target = 'owner' and p_role <> 'owner'
     and (select count(*) from public.business_members where business_id = p_business and role = 'owner') = 1 then
    raise exception 'A business must keep at least one owner' using errcode = '23514';
  end if;
  insert into public.business_members (business_id, user_id, role, added_by)
  values (p_business, target, p_role, auth.uid())
  on conflict (business_id, user_id) do update set role = excluded.role;
  insert into public.audit_log (business_id, user_id, action, detail)
  values (p_business, auth.uid(), 'member.set', jsonb_build_object('member', target, 'role', p_role));
  return target;
end $$;

create or replace function public.remove_member(p_business uuid, p_user uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare me text; their text;
begin
  -- Anyone may leave a business; removing someone else needs owner or admin.
  if p_user = auth.uid() then
    me := public.require_role(p_business, array['owner', 'admin', 'editor', 'viewer']);
  else
    me := public.require_role(p_business, array['owner', 'admin']);
  end if;
  select role into their from public.business_members where business_id = p_business and user_id = p_user;
  if their is null then return; end if;
  if their = 'owner' and me <> 'owner' then
    raise exception 'Only an owner can remove an owner' using errcode = '42501';
  end if;
  if their = 'owner' and (select count(*) from public.business_members where business_id = p_business and role = 'owner') = 1 then
    raise exception 'A business must keep at least one owner' using errcode = '23514';
  end if;
  delete from public.business_members where business_id = p_business and user_id = p_user;
  insert into public.audit_log (business_id, user_id, action, detail)
  values (p_business, auth.uid(), 'member.remove', jsonb_build_object('member', p_user));
end $$;

-- Member list with emails, for the team screen (members only).
create or replace function public.list_members(p_business uuid)
returns table (user_id uuid, email text, role text, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_role(p_business, array['owner', 'admin', 'editor', 'viewer']);
  return query
    select m.user_id, u.email::text, m.role, m.created_at
      from public.business_members m join auth.users u on u.id = m.user_id
     where m.business_id = p_business
     order by m.created_at;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.create_business(uuid, text, jsonb)',
    'public.save_business(uuid, jsonb, integer)',
    'public.delete_business(uuid)',
    'public.set_member(uuid, text, text)',
    'public.remove_member(uuid, uuid)',
    'public.list_members(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
