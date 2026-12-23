-- 台股交易紀錄（已在 Supabase 執行過）
create table if not exists budget.stock_trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null, code text not null, name text,
  side text not null check (side in ('buy','sell','div')),
  shares numeric not null default 0, amount numeric not null check (amount >= 0),
  tx_id uuid references budget.transactions(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table budget.stock_trades enable row level security;
create policy "own stock trades" on budget.stock_trades for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
