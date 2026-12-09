-- Venda Fácil | Execute once in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  role text not null default 'seller' check (role in ('seller','director','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete restrict,
  client_name text,
  product_name text,
  amount numeric(12,2) not null check (amount > 0),
  paid boolean not null default true,
  payment_method text check (payment_method in ('dinheiro','pix','cartao') or payment_method is null),
  created_at timestamptz not null default now(),
  constraint unpaid_has_no_payment_method check (paid or payment_method is null)
);

create index if not exists sales_created_at_idx on public.sales(created_at desc);
create index if not exists sales_seller_created_at_idx on public.sales(seller_id, created_at desc);

-- This function is used by RLS policies without exposing role updates to the browser.
create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;
revoke all on function public.current_app_role() from public;
grant execute on function public.current_app_role() to authenticated;

-- Every self-service signup is a seller. The browser cannot choose its role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    'seller'
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_vendafacil on auth.users;
create trigger on_auth_user_created_vendafacil
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.sales enable row level security;

-- Profiles: each user sees their own profile; directors/admins can see the team.
drop policy if exists "profiles_select_self_or_management" on public.profiles;
create policy "profiles_select_self_or_management" on public.profiles
for select to authenticated
using (id = auth.uid() or public.current_app_role() in ('director','admin'));

-- No client-side INSERT/UPDATE/DELETE policy on profiles. Role changes happen only
-- through the trusted Edge Function using the server-side service-role key.

-- Sales: sellers see only their own records; directors/admins see all records.
drop policy if exists "sales_select_own_or_management" on public.sales;
create policy "sales_select_own_or_management" on public.sales
for select to authenticated
using (seller_id = auth.uid() or public.current_app_role() in ('director','admin'));

drop policy if exists "sales_insert_own" on public.sales;
create policy "sales_insert_own" on public.sales
for insert to authenticated
with check (
  seller_id = auth.uid()
  and public.current_app_role() in ('seller','director','admin')
);

-- Only administrators may change or remove a sale (not exposed in this first UI release).
drop policy if exists "sales_update_admin" on public.sales;
create policy "sales_update_admin" on public.sales
for update to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

drop policy if exists "sales_delete_admin" on public.sales;
create policy "sales_delete_admin" on public.sales
for delete to authenticated
using (public.current_app_role() = 'admin');

grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.sales to authenticated;
