-- Desfaz 20261216000001_etapas_situacao.sql (decisão 83, Fase 1).
-- Apaga as etapas e os campos novos das tarefas; o resto fica como antes.
-- Rodar só com confirmação da usuária.

drop trigger if exists task_steps_inicia_tarefa on public.task_steps;
drop function if exists public.task_steps_inicia_tarefa();
drop table if exists public.task_steps;

drop trigger if exists tasks_sincroniza_situacao on public.tasks;
drop function if exists public.tasks_sincroniza_situacao();
drop index if exists public.tasks_user_follow_up_idx;

alter table public.tasks
  drop constraint if exists tasks_aguardando_completo,
  drop column if exists start_on,
  drop column if exists wait_days,
  drop column if exists done_criteria,
  drop column if exists next_action,
  drop column if exists blocked_reason,
  drop column if exists follow_up_on,
  drop column if exists waiting_since,
  drop column if exists waiting_for,
  drop column if exists follow_up_status;
