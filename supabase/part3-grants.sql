-- 每日預算帳本：分段執行版（完整版 schema.sql 逾時時使用）。依 1 → 2 → 3 順序各執行一次。
-- 第 3 段：授權 App 使用 budget 區塊

-- 讓 App（登入的使用者）和自動入帳 API（service_role）能使用這個區塊；未登入者沒有權限
grant usage on schema budget to authenticated, service_role;
grant select, insert, update, delete on all tables in schema budget to authenticated, service_role;
alter default privileges in schema budget grant select, insert, update, delete on tables to authenticated, service_role;
