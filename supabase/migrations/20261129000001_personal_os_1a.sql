-- Personal OS — Etapa 1A (29/11/2026)
-- Decisões 53 (performance), 54 (Execução/Pomodoro) e 58 (energia 5).

-- ---------- Manutenção diária da fila (decisão 53) ----------
-- Antes, `devolver_tarefas_vencidas` rodava em toda abertura do Hoje.
-- Agora roda no máximo uma vez por dia por usuária.

alter table public.user_preferences
  add column last_maintenance_on date;

create or replace function public.manutencao_diaria(p_today date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  n integer := 0;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.user_preferences p where p.user_id = uid and p.last_maintenance_on = p_today
  ) then
    return 0;
  end if;
  n := public.devolver_tarefas_vencidas(p_today);
  update public.user_preferences set last_maintenance_on = p_today where user_id = uid;
  return n;
end;
$$;

revoke all on function public.manutencao_diaria(date) from public, anon;
grant execute on function public.manutencao_diaria(date) to authenticated;

-- ---------- Energia 5 em 08:00–09:30 (decisão 58) ----------
-- Só altera curvas que ainda estão iguais à curva inicial (não sobrescreve ajustes).

update public.user_preferences
   set energy_curve = '[
     {"start":"00:00","end":"06:00","level":1},
     {"start":"06:00","end":"08:00","level":3},
     {"start":"08:00","end":"09:30","level":5},
     {"start":"09:30","end":"12:00","level":4},
     {"start":"12:00","end":"15:00","level":3},
     {"start":"15:00","end":"17:00","level":2},
     {"start":"17:00","end":"19:30","level":4},
     {"start":"19:30","end":"21:00","level":2},
     {"start":"21:00","end":"24:00","level":1}
   ]'::jsonb
 where energy_curve = '[
     {"start":"00:00","end":"06:00","level":1},
     {"start":"06:00","end":"09:00","level":3},
     {"start":"09:00","end":"12:00","level":4},
     {"start":"12:00","end":"15:00","level":3},
     {"start":"15:00","end":"17:00","level":2},
     {"start":"17:00","end":"19:30","level":4},
     {"start":"19:30","end":"21:00","level":2},
     {"start":"21:00","end":"24:00","level":1}
   ]'::jsonb;

-- ---------- Subpassos da tarefa (decisão 54) ----------

alter table public.tasks
  add column steps jsonb not null default '[]'::jsonb,
  add constraint tasks_steps_formato check (
    jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 12
  );

-- ---------- Sessões de foco (decisão 54) ----------

alter table public.task_sessions
  add column planned_min smallint check (planned_min between 1 and 180),
  add column interruptions jsonb not null default '[]'::jsonb,
  add constraint task_sessions_interrupcoes_formato check (
    jsonb_typeof(interruptions) = 'array' and jsonb_array_length(interruptions) <= 50
  );

-- No máximo uma sessão em andamento por usuária.
create unique index task_sessions_uma_aberta_idx
  on public.task_sessions (user_id) where ended_at is null;

create index task_sessions_user_started_idx on public.task_sessions (user_id, started_at);

/** Começa uma sessão de foco numa tarefa. Devolve o id da sessão. */
create or replace function public.iniciar_sessao_foco(p_task_id uuid, p_planned_min integer)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  nova uuid;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if p_planned_min is null or p_planned_min < 1 or p_planned_min > 180 then
    raise exception 'Duração do foco inválida (1 a 180 minutos).' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.tasks t where t.id = p_task_id and t.user_id = uid and t.status in ('na_fila', 'agendada')
  ) then
    raise exception 'Tarefa não encontrada ou já encerrada.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.task_sessions s where s.user_id = uid and s.ended_at is null) then
    raise exception 'Já existe uma sessão em andamento.' using errcode = 'P0001';
  end if;
  insert into public.task_sessions (user_id, task_id, started_at, planned_min, minutes)
  values (uid, p_task_id, now(), p_planned_min, 0)
  returning id into nova;
  return nova;
end;
$$;

/** Acrescenta uma interrupção (texto curto) à sessão em andamento. */
create or replace function public.registrar_interrupcao(p_session_id uuid, p_note text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if p_note is null or char_length(btrim(p_note)) = 0 or char_length(p_note) > 200 then
    raise exception 'Escreva a interrupção em até 200 caracteres.' using errcode = 'P0001';
  end if;
  update public.task_sessions
     set interruptions = interruptions || jsonb_build_array(jsonb_build_object('at', now(), 'note', btrim(p_note)))
   where id = p_session_id and user_id = uid and ended_at is null;
  if not found then
    raise exception 'Sessão não encontrada ou já encerrada.' using errcode = 'P0001';
  end if;
end;
$$;

/**
 * Encerra a sessão. Os minutos são calculados no banco a partir do início,
 * limitados ao tempo planejado (uma sessão esquecida aberta não vira 3 horas).
 * Com `p_concluir`, conclui a tarefa e os encaixes ainda planejados dela.
 */
create or replace function public.registrar_sessao_foco(p_session_id uuid, p_notes text, p_concluir boolean)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s public.task_sessions%rowtype;
  fim timestamptz := now();
  mins integer;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if p_notes is not null and char_length(p_notes) > 1000 then
    raise exception 'Anotações com no máximo 1000 caracteres.' using errcode = 'P0001';
  end if;

  select * into s from public.task_sessions where id = p_session_id and user_id = uid for update;
  if not found or s.ended_at is not null then
    raise exception 'Sessão não encontrada ou já encerrada.' using errcode = 'P0001';
  end if;

  mins := least(floor(extract(epoch from (fim - s.started_at)) / 60)::integer, coalesce(s.planned_min, 180));
  mins := greatest(mins, 0);
  if s.planned_min is not null and fim > s.started_at + make_interval(mins => s.planned_min) then
    fim := s.started_at + make_interval(mins => s.planned_min);
  end if;

  update public.task_sessions
     set ended_at = fim, minutes = mins, notes = nullif(btrim(coalesce(p_notes, '')), '')
   where id = s.id;

  if p_concluir then
    update public.tasks set status = 'concluida', completed_at = now() where id = s.task_id and user_id = uid;
    update public.scheduled_items set status = 'concluido'
     where task_id = s.task_id and user_id = uid and status = 'planejado';
    insert into public.execution_records (user_id, task_id, outcome, actual_min, notes)
    values (uid, s.task_id, 'concluida', mins, 'Concluída na aba Execução.');
  end if;

  return mins;
end;
$$;

revoke all on function public.iniciar_sessao_foco(uuid, integer) from public, anon;
revoke all on function public.registrar_interrupcao(uuid, text) from public, anon;
revoke all on function public.registrar_sessao_foco(uuid, text, boolean) from public, anon;
grant execute on function public.iniciar_sessao_foco(uuid, integer) to authenticated;
grant execute on function public.registrar_interrupcao(uuid, text) to authenticated;
grant execute on function public.registrar_sessao_foco(uuid, text, boolean) to authenticated;
