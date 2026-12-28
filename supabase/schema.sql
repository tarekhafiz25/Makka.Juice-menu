-- =====================================================================
-- عصير مكة — Makka Juice — Supabase PostgreSQL Schema & Realtime Setup
-- شغّل هذا الكود مرة واحدة داخل Supabase Dashboard → SQL Editor → Run
-- =====================================================================

-- 1. إعدادات النظام العامة (العلامة التجارية، العروض، الدفع الإلكتروني، الولاء)
create table if not exists public.makka_settings (
  id text primary key default 'global',
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. الفروع (الإسكندرية، القاهرة والجيزة، الدلتا، الساحل الشمالي...)
create table if not exists public.makka_branches (
  id text primary key,
  name text not null,
  zone text not null default 'الإسكندرية',
  address text not null default '',
  whatsapp text not null default '01000783581',
  phone text not null default '17370',
  price_tier text not null default 'alexandria',
  lat double precision,
  lng double precision,
  delivery_fee numeric not null default 20,
  min_order numeric not null default 50,
  open_time text not null default '09:00',
  close_time text not null default '03:00',
  is_24h boolean not null default false,
  active boolean not null default true,
  branch_pin text not null default '1234',
  instapay_handle text not null default '',
  wallet_number text not null default '',
  offers jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 3. تعديلات الأسعار المخصصة لكل فرع
create table if not exists public.makka_branch_prices (
  branch_id text not null,
  item_id text not null,
  prices jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (branch_id, item_id)
);

-- 4. حالة توفر الأصناف (متوفر / غير متوفر مؤقتاً) لكل فرع
create table if not exists public.makka_branch_stock (
  branch_id text not null,
  item_id text not null,
  available boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (branch_id, item_id)
);

-- 5. سجل الطلبات المباشر (يظهر لحظياً في شاشة الكاشير والمطبخ ولوحة المالك وتتبع العميل)
create table if not exists public.makka_orders (
  id text primary key,
  branch_id text not null,
  branch_name text not null,
  mode text not null default 'delivery', -- delivery | pickup
  status text not null default 'new',    -- new | confirmed | preparing | out_for_delivery | completed | cancelled
  payment_method text not null default 'cash', -- cash | instapay | wallet | card
  payment_ref text not null default '',
  customer_name text not null default 'عميل عصير مكة',
  customer_phone text not null default '',
  customer_address text not null default '',
  items jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  delivery_fee numeric not null default 0,
  discount numeric not null default 0,
  promo_code text not null default '',
  loyalty_redeemed numeric not null default 0,
  loyalty_earned integer not null default 0,
  total numeric not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_makka_orders_branch_created
  on public.makka_orders (branch_id, created_at desc);
create index if not exists idx_makka_orders_phone
  on public.makka_orders (customer_phone);

-- 6. محفظة الولاء ونقاط الكاش باك للعملاء (مربوطة برقم الموبايل)
create table if not exists public.makka_customers (
  phone text primary key,
  name text not null default 'عميل عصير مكة',
  points integer not null default 0,
  total_orders integer not null default 0,
  total_spent numeric not null default 0,
  last_branch_id text not null default '',
  last_order_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. تفعيل التحديث اللحظي (Supabase Realtime) لكل الجداول
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'makka_orders'
  ) then
    alter publication supabase_realtime add table public.makka_orders;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'makka_branches'
  ) then
    alter publication supabase_realtime add table public.makka_branches;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'makka_branch_prices'
  ) then
    alter publication supabase_realtime add table public.makka_branch_prices;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'makka_branch_stock'
  ) then
    alter publication supabase_realtime add table public.makka_branch_stock;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'makka_settings'
  ) then
    alter publication supabase_realtime add table public.makka_settings;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'makka_customers'
  ) then
    alter publication supabase_realtime add table public.makka_customers;
  end if;
end $$;

-- 8. سياسات الحماية (Row Level Security) — مهيأة للعمل المباشر مع مفتاح Anon
alter table public.makka_settings enable row level security;
alter table public.makka_branches enable row level security;
alter table public.makka_branch_prices enable row level security;
alter table public.makka_branch_stock enable row level security;
alter table public.makka_orders enable row level security;
alter table public.makka_customers enable row level security;

-- سماح القراءة والكتابة للتطبيق (يمكنك تقييد الكتابة بـ Supabase Auth لاحقاً للمالك والكاشير)
drop policy if exists "makka_settings_all" on public.makka_settings;
create policy "makka_settings_all" on public.makka_settings for all using (true) with check (true);

drop policy if exists "makka_branches_all" on public.makka_branches;
create policy "makka_branches_all" on public.makka_branches for all using (true) with check (true);

drop policy if exists "makka_branch_prices_all" on public.makka_branch_prices;
create policy "makka_branch_prices_all" on public.makka_branch_prices for all using (true) with check (true);

drop policy if exists "makka_branch_stock_all" on public.makka_branch_stock;
create policy "makka_branch_stock_all" on public.makka_branch_stock for all using (true) with check (true);

drop policy if exists "makka_orders_all" on public.makka_orders;
create policy "makka_orders_all" on public.makka_orders for all using (true) with check (true);

drop policy if exists "makka_customers_all" on public.makka_customers;
create policy "makka_customers_all" on public.makka_customers for all using (true) with check (true);
