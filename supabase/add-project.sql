-- 專案標籤（例如 日本旅遊）：專案花費不扣每日預算，統計可切換含/不含
alter table budget.transactions add column if not exists project text;
notify pgrst, 'reload schema';
