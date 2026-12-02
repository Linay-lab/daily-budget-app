-- 每日預算帳本：分段執行版（完整版 schema.sql 逾時時使用）。依 1 → 2 → 3 順序各執行一次。
-- 第 2 段：開啟 RLS，每人只看得到自己的資料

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

