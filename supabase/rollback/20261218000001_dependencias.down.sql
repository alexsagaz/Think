-- Desfaz 20261218000001_dependencias.sql (dependências entre tarefas).
drop trigger if exists tasks_libera_dependentes on public.tasks;
drop function if exists public.tasks_libera_dependentes();
drop table if exists public.task_dependencies;
drop function if exists public.task_dependencies_sem_ciclo();
alter table public.tasks drop column if exists released_at;
