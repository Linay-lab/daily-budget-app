-- 每日預算帳本：Supabase 資料庫結構（獨立 budget 區塊版）
-- 可以放進已經有其他 App 的 Supabase 專案：所有資料表都在 budget schema，
-- 不會建立、修改或刪除 public schema 的任何東西，也不會在 auth.users 上加觸發器。
-- 在 SQL Editor 貼上整份執行一次即可；重複執行也安全。

create schema if not exists budget;

-- 使用者設定（第一次登入時由 App 自動建立）
create table if not exists budget.profiles (
  id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  monthly_budget integer not null default 20000,
  carrier_code text,
  ingest_token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  created_at timestamptz not null default now()
);

create table if not exists budget.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  type text not null check (type in ('bank','card','cash')),
  base numeric not null default 0,
  base_date date not null default current_date,
  base_ts timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists budget.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  date date not null,
  amount numeric not null check (amount > 0),
  name text not null default '',
  items text,
  category text,
  account_id uuid references budget.accounts(id) on delete set null,
  to_account_id uuid references budget.accounts(id) on delete set null,
  kind text not null default 'exp' check (kind in ('exp','inc','xfer')),
  source text not null default 'manual' check (source in ('manual','carrier','scan','auto','recurring')),
  invoice_no text,
  note text,
  excluded boolean not null default false,
  recurring_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists budget_tx_user_date on budget.transactions(user_id, date);
create unique index if not exists budget_tx_user_invoice on budget.transactions(user_id, invoice_no) where invoice_no is not null;
create unique index if not exists budget_tx_recurring_once on budget.transactions(recurring_id, date) where recurring_id is not null;

create table if not exists budget.month_budgets (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  month text not null,
  amount integer not null,
  primary key (user_id, month)
);

create table if not exists budget.day_overrides (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  date date not null,
  amount integer not null,
  primary key (user_id, date)
);

create table if not exists budget.category_budgets (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  category text not null,
  amount integer not null,
  primary key (user_id, category)
);

create table if not exists budget.rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  keyword text not null,
  action text not null check (action in ('exclude','delete'))
);

create table if not exists budget.recurring (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  amount numeric not null check (amount > 0),
  category text not null default '居家',
  account_id uuid references budget.accounts(id) on delete set null,
  day_of_month integer not null check (day_of_month between 1 and 31),
  active boolean not null default true
);

-- Row Level Security：每個人只看得到自己的資料
alter table budget.accounts enable row level security;
drop policy if exists own_rows on budget.accounts;
create policy own_rows on budget.accounts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table budget.transactions enable row level security;
drop policy if exists own_rows on budget.transactions;
create policy own_rows on budget.transactions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table budget.month_budgets enable row level security;
drop policy if exists own_rows on budget.month_budgets;
create policy own_rows on budget.month_budgets for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table budget.day_overrides enable row level security;
drop policy if exists own_rows on budget.day_overrides;
create policy own_rows on budget.day_overrides for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table budget.category_budgets enable row level security;
drop policy if exists own_rows on budget.category_budgets;
create policy own_rows on budget.category_budgets for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table budget.rules enable row level security;
drop policy if exists own_rows on budget.rules;
create policy own_rows on budget.rules for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table budget.recurring enable row level security;
drop policy if exists own_rows on budget.recurring;
create policy own_rows on budget.recurring for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
alter table budget.profiles enable row level security;
drop policy if exists own_profile on budget.profiles;
create policy own_profile on budget.profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- 讓 App（登入的使用者）和自動入帳 API（service_role）能使用這個區塊；未登入者沒有權限
grant usage on schema budget to authenticated, service_role;
grant select, insert, update, delete on all tables in schema budget to authenticated, service_role;
alter default privileges in schema budget grant select, insert, update, delete on tables to authenticated, service_role;

-- 新增「備註」欄位（舊資料庫補欄位用，重複執行沒關係）
alter table budget.transactions add column if not exists note text;
