-- Desfaz 20261218000002_importacao.sql (chaves de importação).
drop index if exists public.tasks_import_key_idx;
drop index if exists public.projects_import_key_idx;
alter table public.tasks drop column if exists import_key;
alter table public.projects drop column if exists import_key;
