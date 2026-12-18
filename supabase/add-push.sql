-- 記帳提醒推播（已在 Supabase 執行過）：
-- 1. budget.push_subs 存每支手機的推播訂閱與提醒時間（RLS：只能管自己的）
-- 2. Vault 存 VAPID 私鑰（budget_vapid_private）與 cron 密碼（budget_cron_secret），不放在程式碼裡
-- 3. Edge Function budget-remind（原始碼在 supabase/functions/budget-remind）
-- 4. pg_cron 每 5 分鐘用 pg_net 呼叫 Edge Function
create table if not exists budget.push_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null, auth text not null,
  remind_at text not null default '21:00', only_if_empty boolean not null default true,
  last_sent date, created_at timestamptz not null default now()
);
alter table budget.push_subs enable row level security;
create policy "own push subs" on budget.push_subs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- vault.create_secret('<VAPID 私鑰>','budget_vapid_private'); vault.create_secret('<隨機密碼>','budget_cron_secret');
-- budget.push_vapid()：security definer，只給 service_role 讀私鑰
-- cron.schedule('budget-remind','*/5 * * * *', net.http_post(... x-cron-secret ...))
