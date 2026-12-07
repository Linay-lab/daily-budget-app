-- 記帳「備註」欄位：在 Supabase SQL Editor 執行一次即可，重複執行沒關係，不會動到現有資料
alter table budget.transactions add column if not exists note text;
notify pgrst, 'reload schema';
