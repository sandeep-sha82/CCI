-- SevaDesk mobile starter schema.
-- Apply in Supabase SQL Editor, then promote the first administrator using the
-- commented INSERT at the end. Do not collect/store Aadhaar numbers or scans
-- until a reviewed, secure document workflow and retention policy are ready.

create extension if not exists pgcrypto;

create table if not exists public.service_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_service_admin()
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$ select exists (select 1 from public.service_admins where user_id = auth.uid()); $$;

create table if not exists public.service_app_settings (
  id smallint primary key check (id = 1),
  app_logo_url text
);
insert into public.service_app_settings(id, app_logo_url) values (1, null) on conflict (id) do nothing;

create table if not exists public.service_categories (
  id uuid primary key default gen_random_uuid(),
  title text not null unique,
  icon text not null default '▣',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.service_categories(id),
  title text not null,
  description text not null default '',
  price numeric(10,2) not null check (price >= 0),
  eta text not null default 'To be confirmed',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.service_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'received' check (status in ('received','in_review','in_progress','completed','cancelled')),
  subtotal numeric(10,2) not null default 0 check (subtotal >= 0),
  contact_email text,
  contact_phone text,
  payment_status text not null default 'not_started' check (payment_status in ('not_started','pending','paid','failed','refunded')),
  payment_provider text,
  payment_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.service_orders(id) on delete cascade,
  service_id uuid references public.services(id) on delete set null,
  service_title text not null,
  unit_price numeric(10,2) not null check (unit_price >= 0),
  quantity integer not null check (quantity between 1 and 25),
  line_total numeric(10,2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

-- Protect against a request being placed between the app's check and delete.
-- The order function locks the selected service while taking its price; a
-- concurrent delete waits for that lock, then this trigger sees the new order.
create or replace function public.prevent_service_delete_with_active_requests()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1
    from public.order_items oi
    join public.service_orders so on so.id = oi.order_id
    where oi.service_id = old.id
      and so.status not in ('completed', 'cancelled')
  ) then
    raise exception 'This service has active requests. Complete or cancel them before deleting it.' using errcode = '23503';
  end if;
  return old;
end;
$$;

drop trigger if exists prevent_service_delete_with_active_requests on public.services;
create trigger prevent_service_delete_with_active_requests
before delete on public.services
for each row execute function public.prevent_service_delete_with_active_requests();

create index if not exists service_orders_user_created_idx on public.service_orders(user_id, created_at desc);
create index if not exists services_category_active_idx on public.services(category_id, active, sort_order);
create index if not exists order_items_order_idx on public.order_items(order_id);

alter table public.service_admins enable row level security;
alter table public.service_app_settings enable row level security;
alter table public.service_categories enable row level security;
alter table public.services enable row level security;
alter table public.service_orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "Admins can read admin list" on public.service_admins;
create policy "Admins can read admin list" on public.service_admins for select to authenticated using (public.is_service_admin());
drop policy if exists "Anyone can read app branding" on public.service_app_settings;
create policy "Anyone can read app branding" on public.service_app_settings for select to anon, authenticated using (true);
drop policy if exists "Admins can update app branding" on public.service_app_settings;
create policy "Admins can update app branding" on public.service_app_settings for update to authenticated using (public.is_service_admin()) with check (public.is_service_admin());
drop policy if exists "Users can read active categories" on public.service_categories;
create policy "Users can read active categories" on public.service_categories for select to anon, authenticated using (active or public.is_service_admin());
drop policy if exists "Admins can manage categories" on public.service_categories;
create policy "Admins can manage categories" on public.service_categories for all to authenticated using (public.is_service_admin()) with check (public.is_service_admin());
drop policy if exists "Users can read active services" on public.services;
create policy "Users can read active services" on public.services for select to anon, authenticated using (active or public.is_service_admin());
drop policy if exists "Admins can manage services" on public.services;
create policy "Admins can manage services" on public.services for all to authenticated using (public.is_service_admin()) with check (public.is_service_admin());
drop policy if exists "Users can read own orders and admins all" on public.service_orders;
create policy "Users can read own orders and admins all" on public.service_orders for select to authenticated using (user_id = auth.uid() or public.is_service_admin());
drop policy if exists "Admins can update orders" on public.service_orders;
create policy "Admins can update orders" on public.service_orders for update to authenticated using (public.is_service_admin()) with check (public.is_service_admin());
drop policy if exists "Users can read own order items and admins all" on public.order_items;
create policy "Users can read own order items and admins all" on public.order_items for select to authenticated using (public.is_service_admin() or exists (select 1 from public.service_orders o where o.id = order_id and o.user_id = auth.uid()));

-- Clients only submit service IDs and quantities. The database selects current
-- prices and writes immutable order line snapshots in one transaction.
create or replace function public.place_service_order(
  p_items jsonb,
  p_contact_email text default null,
  p_contact_phone text default null
) returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_order_id uuid;
  v_total numeric(10,2) := 0;
  v_item record;
  v_service public.services%rowtype;
  v_quantity integer;
begin
  if auth.uid() is null then raise exception 'Sign in before placing an order.'; end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Cart items must be a list.'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'Your cart is empty.'; end if;
  if jsonb_array_length(p_items) > 30 then raise exception 'Too many cart lines.'; end if;
  insert into public.service_orders(user_id, contact_email, contact_phone)
    values (auth.uid(), nullif(trim(p_contact_email), ''), nullif(trim(p_contact_phone), ''))
    returning id into v_order_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_quantity := (v_item.value->>'quantity')::integer;
    if v_quantity < 1 or v_quantity > 25 then raise exception 'Invalid item quantity.'; end if;
    select * into v_service from public.services where id = (v_item.value->>'service_id')::uuid and active = true for share;
    if not found then raise exception 'A selected service is no longer available.'; end if;
    if not exists (select 1 from public.service_categories where id = v_service.category_id and active = true) then raise exception 'A selected service category is no longer available.'; end if;
    insert into public.order_items(order_id, service_id, service_title, unit_price, quantity, line_total)
      values (v_order_id, v_service.id, v_service.title, v_service.price, v_quantity, v_service.price * v_quantity);
    v_total := v_total + v_service.price * v_quantity;
  end loop;
  update public.service_orders set subtotal = v_total where id = v_order_id;
  return v_order_id;
end;
$$;
revoke all on function public.place_service_order(jsonb, text, text) from public, anon;
grant execute on function public.place_service_order(jsonb, text, text) to authenticated;

grant select on public.service_categories, public.services to anon, authenticated;
grant select on public.service_app_settings to anon, authenticated;
grant update (app_logo_url) on public.service_app_settings to authenticated;
grant select on public.service_orders, public.order_items, public.service_admins to authenticated;
grant update (status) on public.service_orders to authenticated;
grant insert, update, delete on public.service_categories, public.services to authenticated;

insert into public.service_categories(title, icon, sort_order) values
  ('Identity','▣',1), ('Tax & PAN','₹',2), ('Driving','↗',3), ('Other services','•••',4)
on conflict (title) do nothing;

-- After creating the first administrator in Supabase Auth, run with that UUID:
-- insert into public.service_admins(user_id) values ('00000000-0000-0000-0000-000000000000');
