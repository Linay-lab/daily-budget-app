-- 每日預算帳本：Supabase 資料庫結構
-- 在 Supabase Dashboard → SQL Editor 貼上整份執行一次即可。
-- 每位使用者只能讀寫自己的資料（Row Level Security）。

create extension if not exists pgcrypto;

-- 使用者設定
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  monthly_budget integer not null default 20000,
  carrier_code text,                       -- 手機條碼，例如 /ABC+123
  ingest_token text not null unique default encode(gen_random_bytes(18), 'hex'),
  created_at timestamptz not null default now()
);

-- 帳戶：銀行 / 信用卡 / 現金
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  type text not null check (type in ('bank','card','cash')),
  base numeric not null default 0,         -- 對帳金額（信用卡以負數表示應繳）
  base_date date not null default current_date,
  base_ts timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 收支紀錄
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  date date not null,
  amount numeric not null check (amount > 0),
  name text not null default '',
  items text,
  category text,
  account_id uuid references public.accounts(id) on delete set null,
  to_account_id uuid references public.accounts(id) on delete set null,
  kind text not null default 'exp' check (kind in ('exp','inc','xfer')),
  source text not null default 'manual' check (source in ('manual','carrier','scan','auto','recurring')),
  invoice_no text,
  excluded boolean not null default false,  -- 不是自己要用的：不算進預算
  recurring_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists tx_user_date on public.transactions(user_id, date);
create unique index if not exists tx_user_invoice on public.transactions(user_id, invoice_no) where invoice_no is not null;
create unique index if not exists tx_recurring_once on public.transactions(recurring_id, date) where recurring_id is not null;

-- 每月預算（覆寫預設值）
create table if not exists public.month_budgets (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  month text not null,                       -- YYYY-MM
  amount integer not null,
  primary key (user_id, month)
);

-- 手動指定某天的預算
create table if not exists public.day_overrides (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  date date not null,
  amount integer not null,
  primary key (user_id, date)
);

-- 分類預算
create table if not exists public.category_budgets (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  category text not null,
  amount integer not null,
  primary key (user_id, category)
);

-- 自動排除 / 刪除規則
create table if not exists public.rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  keyword text not null,
  action text not null check (action in ('exclude','delete'))
);

-- 固定支出
create table if not exists public.recurring (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  amount numeric not null check (amount > 0),
  category text not null default '居家',
  account_id uuid references public.accounts(id) on delete set null,
  day_of_month integer not null check (day_of_month between 1 and 31),
  active boolean not null default true
);

-- Row Level Security：每個人只看得到自己的資料
do $$
declare t text;
begin
  foreach t in array array['accounts','transactions','month_budgets','day_overrides','category_budgets','rules','recurring'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());

-- 新使用者註冊時自動建立設定與一個現金帳戶
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id) values (new.id) on conflict do nothing;
  insert into public.accounts(user_id, name, type, base) values (new.id, '錢包現金', 'cash', 0);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
