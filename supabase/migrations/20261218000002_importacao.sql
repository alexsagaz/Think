-- =====================================================================
-- Projetos de trabalho, Fase 3 (decisão 83): importação por JSON.
-- A `chave` do JSON fica em `import_key`, única por conta. Só acrescenta.
-- Para desfazer: supabase/rollback/20261218000002_importacao.down.sql
-- =====================================================================

alter table public.projects
  add column import_key text check (import_key is null or char_length(import_key) between 1 and 80);
alter table public.tasks
  add column import_key text check (import_key is null or char_length(import_key) between 1 and 80);

create unique index projects_import_key_idx on public.projects (user_id, import_key) where import_key is not null;
create unique index tasks_import_key_idx on public.tasks (user_id, import_key) where import_key is not null;
