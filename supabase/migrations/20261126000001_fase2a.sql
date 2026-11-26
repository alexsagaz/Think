-- =====================================================================
-- Fase 2A — Fila de tarefas, plano por data, casa com horário e execução
-- =====================================================================

-- ---------- Projetos ----------

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  theme text check (theme in ('conteudo', 'artesanato', 'edicao', 'hobby', 'estudos', 'casa', 'pessoal')),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);

create trigger projects_updated_at before update on public.projects
for each row execute function public.set_updated_at();

alter table public.projects enable row level security;
create policy projects_dono_select on public.projects for select to authenticated using ((select auth.uid()) = user_id);
create policy projects_dono_insert on public.projects for insert to authenticated with check ((select auth.uid()) = user_id);
create policy projects_dono_update on public.projects for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy projects_dono_delete on public.projects for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;

alter table public.tasks add column project_id uuid;
alter table public.tasks
  add constraint tasks_project_fk foreign key (project_id, user_id)
  references public.projects (id, user_id) on delete set null (project_id);

-- ---------- Blocos-hábito ----------

alter table public.routine_blocks add column is_habit boolean not null default false;

-- ---------- Camada por data ----------

alter table public.scheduled_items add column focus text check (char_length(focus) <= 300);

-- Uma instância por bloco e data.
create unique index scheduled_items_bloco_data_uniq
  on public.scheduled_items (user_id, routine_block_id, date)
  where source = 'rotina';

-- Cada ocorrência tem no máximo um encaixe planejado por vez (adiada pode ser reencaixada).
create unique index scheduled_items_ocorrencia_uniq
  on public.scheduled_items (occurrence_id)
  where occurrence_id is not null and status = 'planejado';

create index scheduled_items_task_idx on public.scheduled_items (task_id) where task_id is not null;

-- ---------- Dados existentes: bloco Casa e hábitos padrão ----------

insert into public.routine_blocks (
  user_id, profile_id, title, weekdays, start_time, end_time, kind, theme, energy_level, accepts_tasks, notes
)
select p.user_id, p.id, 'Casa', null, '11:00', '11:30', 'remanejavel_dia', 'casa', 3, true,
       'Tarefas de casa recorrentes (plantas, roupas, limpeza).'
from public.routine_profiles p
where p.key = 'standard'
  and not exists (
    select 1 from public.routine_blocks b where b.profile_id = p.id and b.theme = 'casa'
  );

update public.routine_blocks
   set is_habit = true
 where title in ('Páginas matinais', 'Academia / exercício');

-- ---------- Seed: aceitar is_habit ----------

create or replace function public.aplicar_rotina_base(payload jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  perfil jsonb;
  bloco jsonb;
  rec jsonb;
  prefs jsonb := payload -> 'preferences';
  novo_perfil uuid;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('aplicar_rotina_base:' || uid::text, 0));

  if exists (select 1 from public.routine_profiles where user_id = uid) then
    return false;
  end if;

  if prefs is not null then
    insert into public.user_preferences (
      user_id, timezone, energy_curve, study_focus_min, study_break_min, default_min_session_min
    ) values (
      uid,
      coalesce(prefs ->> 'timezone', 'America/Sao_Paulo'),
      coalesce(prefs -> 'energy_curve', '[]'::jsonb),
      coalesce((prefs ->> 'study_focus_min')::smallint, 45),
      coalesce((prefs ->> 'study_break_min')::smallint, 15),
      coalesce((prefs ->> 'default_min_session_min')::smallint, 30)
    )
    on conflict (user_id) do nothing;
  end if;

  for perfil in select value from jsonb_array_elements(coalesce(payload -> 'profiles', '[]'::jsonb))
  loop
    insert into public.routine_profiles (user_id, key, name, weekdays)
    values (
      uid,
      perfil ->> 'key',
      perfil ->> 'name',
      coalesce(public.jsonb_para_smallint_array(perfil -> 'weekdays'), '{}')
    )
    returning id into novo_perfil;

    for bloco in select value from jsonb_array_elements(coalesce(perfil -> 'blocks', '[]'::jsonb))
    loop
      insert into public.routine_blocks (
        user_id, profile_id, title, weekdays, start_time, end_time, kind, theme,
        energy_level, accepts_tasks, active, notes, is_habit
      ) values (
        uid,
        novo_perfil,
        bloco ->> 'title',
        public.jsonb_para_smallint_array(bloco -> 'weekdays'),
        (bloco ->> 'start_time')::time,
        (bloco ->> 'end_time')::time,
        bloco ->> 'kind',
        bloco ->> 'theme',
        (bloco ->> 'energy_level')::smallint,
        coalesce((bloco ->> 'accepts_tasks')::boolean, false),
        coalesce((bloco ->> 'active')::boolean, true),
        bloco ->> 'notes',
        coalesce((bloco ->> 'is_habit')::boolean, false)
      );
    end loop;
  end loop;

  for rec in select value from jsonb_array_elements(coalesce(payload -> 'recurring', '[]'::jsonb))
  loop
    insert into public.recurring_activities (
      user_id, title, theme, kind, weekdays, times_per_week, target_interval_days,
      duration_min, energy_level, notes
    ) values (
      uid,
      rec ->> 'title',
      rec ->> 'theme',
      rec ->> 'kind',
      coalesce(public.jsonb_para_smallint_array(rec -> 'weekdays'), '{}'),
      (rec ->> 'times_per_week')::smallint,
      (rec ->> 'target_interval_days')::smallint,
      (rec ->> 'duration_min')::smallint,
      (rec ->> 'energy_level')::smallint,
      rec ->> 'notes'
    );
  end loop;

  return true;
end;
$$;

-- ---------- Aprovar proposta de semana (casa) ----------
-- payload.items:    [{key, activity_id, original_date, planned_date, block_id, start_at, end_at, title}]
-- payload.unplaced: [{key, activity_id, original_date, planned_date, title, reason}]
-- Grava somente os itens cujas chaves foram aprovadas. Ocorrências sem horário
-- são criadas (status pendente) quando a proposta é aprovada total ou parcialmente.
create or replace function public.aprovar_proposta(p_proposal_id uuid, p_keys text[])
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  prop public.planning_proposals%rowtype;
  it jsonb;
  occ_id uuid;
  gravados integer := 0;
  total integer;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;

  select * into prop from public.planning_proposals where id = p_proposal_id and user_id = uid for update;
  if not found then
    raise exception 'Proposta não encontrada.' using errcode = 'P0001';
  end if;
  if prop.status <> 'pendente' then
    raise exception 'Esta proposta já foi decidida.' using errcode = 'P0001';
  end if;

  total := jsonb_array_length(coalesce(prop.payload -> 'items', '[]'::jsonb));

  if coalesce(cardinality(p_keys), 0) = 0 then
    update public.planning_proposals set status = 'rejeitada', decided_at = now() where id = prop.id;
    return 0;
  end if;

  for it in select value from jsonb_array_elements(coalesce(prop.payload -> 'items', '[]'::jsonb))
  loop
    if (it ->> 'key') = any (p_keys) then
      insert into public.recurring_occurrences (user_id, activity_id, original_date, planned_date, status)
      values (uid, (it ->> 'activity_id')::uuid, (it ->> 'original_date')::date, (it ->> 'planned_date')::date, 'agendada')
      on conflict (activity_id, original_date)
        do update set planned_date = excluded.planned_date, status = 'agendada'
      returning id into occ_id;

      insert into public.scheduled_items (
        user_id, date, start_at, end_at, source, routine_block_id, occurrence_id, proposal_id,
        title, kind, theme
      ) values (
        uid,
        (it ->> 'planned_date')::date,
        (it ->> 'start_at')::timestamptz,
        (it ->> 'end_at')::timestamptz,
        'recorrencia',
        nullif(it ->> 'block_id', '')::uuid,
        occ_id,
        prop.id,
        it ->> 'title',
        'remanejavel_semana',
        'casa'
      )
      on conflict do nothing;
      gravados := gravados + 1;
    end if;
  end loop;

  -- Ocorrências sem horário entram como pendentes (para encaixe manual).
  for it in select value from jsonb_array_elements(coalesce(prop.payload -> 'unplaced', '[]'::jsonb))
  loop
    insert into public.recurring_occurrences (user_id, activity_id, original_date, planned_date, status)
    values (uid, (it ->> 'activity_id')::uuid, (it ->> 'original_date')::date, (it ->> 'planned_date')::date, 'pendente')
    on conflict (activity_id, original_date) do nothing;
  end loop;

  update public.planning_proposals
     set status = case when gravados >= total then 'aprovada' else 'aprovada_parcial' end,
         decided_at = now()
   where id = prop.id;

  return gravados;
end;
$$;

-- ---------- Encaixar tarefa num bloco/horário ----------
create or replace function public.encaixar_tarefa(
  p_task_id uuid, p_block_id uuid, p_date date, p_start timestamptz, p_end timestamptz
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  t public.tasks%rowtype;
  b_kind text := 'remanejavel_semana';
  novo uuid;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if p_end <= p_start then
    raise exception 'O fim precisa ser depois do início.' using errcode = 'P0001';
  end if;

  select * into t from public.tasks where id = p_task_id and user_id = uid for update;
  if not found then
    raise exception 'Tarefa não encontrada.' using errcode = 'P0001';
  end if;
  if t.status in ('concluida', 'cancelada') then
    raise exception 'Esta tarefa já foi encerrada.' using errcode = 'P0001';
  end if;

  if p_block_id is not null then
    perform 1 from public.routine_blocks where id = p_block_id and user_id = uid;
    if not found then
      raise exception 'Bloco não encontrado.' using errcode = 'P0001';
    end if;
  end if;

  insert into public.scheduled_items (
    user_id, date, start_at, end_at, source, routine_block_id, task_id, title, kind, theme
  ) values (
    uid, p_date, p_start, p_end, 'tarefa', p_block_id, t.id, t.title, b_kind, t.theme
  )
  returning id into novo;

  update public.tasks set status = 'agendada' where id = t.id;
  return novo;
end;
$$;

-- ---------- Encaixar ocorrência (manual, em bloco ou horário livre) ----------
create or replace function public.encaixar_ocorrencia(
  p_occurrence_id uuid, p_block_id uuid, p_date date, p_start timestamptz, p_end timestamptz
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  o public.recurring_occurrences%rowtype;
  a_title text;
  novo uuid;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if p_end <= p_start then
    raise exception 'O fim precisa ser depois do início.' using errcode = 'P0001';
  end if;
  select * into o from public.recurring_occurrences where id = p_occurrence_id and user_id = uid for update;
  if not found then
    raise exception 'Tarefa de casa não encontrada.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.scheduled_items where occurrence_id = o.id and status = 'planejado') then
    raise exception 'Esta tarefa de casa já está encaixada.' using errcode = 'P0001';
  end if;
  if p_block_id is not null then
    perform 1 from public.routine_blocks where id = p_block_id and user_id = uid;
    if not found then
      raise exception 'Bloco não encontrado.' using errcode = 'P0001';
    end if;
  end if;
  select title into a_title from public.recurring_activities where id = o.activity_id;

  insert into public.scheduled_items (
    user_id, date, start_at, end_at, source, routine_block_id, occurrence_id, title, kind, theme
  ) values (
    uid, p_date, p_start, p_end, 'recorrencia', p_block_id, o.id, a_title, 'remanejavel_semana', 'casa'
  )
  returning id into novo;

  update public.recurring_occurrences set status = 'agendada', planned_date = p_date where id = o.id;
  return novo;
end;
$$;

-- ---------- Desencaixar (remover item planejado sem registro) ----------
create or replace function public.desencaixar_item(p_item_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  it public.scheduled_items%rowtype;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  select * into it from public.scheduled_items where id = p_item_id and user_id = uid for update;
  if not found then
    raise exception 'Item não encontrado.' using errcode = 'P0001';
  end if;
  if it.source not in ('tarefa', 'recorrencia') then
    raise exception 'Só tarefas e tarefas de casa podem ser desencaixadas.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.execution_records where scheduled_item_id = it.id) then
    raise exception 'Este item já tem registro de execução; registre outro resultado em vez de remover.' using errcode = 'P0001';
  end if;

  delete from public.scheduled_items where id = it.id;

  if it.task_id is not null then
    update public.tasks
       set status = 'na_fila'
     where id = it.task_id
       and status = 'agendada'
       and not exists (
         select 1 from public.scheduled_items s
          where s.task_id = it.task_id and s.status = 'planejado'
       );
  end if;
  if it.occurrence_id is not null then
    update public.recurring_occurrences set status = 'pendente' where id = it.occurrence_id;
  end if;
end;
$$;

-- ---------- Registrar execução ----------
create or replace function public.registrar_execucao(
  p_item_id uuid, p_outcome text, p_actual_min integer default null, p_notes text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  it public.scheduled_items%rowtype;
  novo_status text;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if p_outcome not in ('concluida', 'parcial', 'adiada', 'cancelada', 'nao_iniciada') then
    raise exception 'Resultado inválido.' using errcode = 'P0001';
  end if;
  if p_actual_min is not null and p_actual_min < 0 then
    raise exception 'Duração inválida.' using errcode = 'P0001';
  end if;

  select * into it from public.scheduled_items where id = p_item_id and user_id = uid for update;
  if not found then
    raise exception 'Item não encontrado.' using errcode = 'P0001';
  end if;

  novo_status := case p_outcome
    when 'concluida' then 'concluido'
    when 'parcial' then 'parcial'
    when 'adiada' then 'adiado'
    when 'cancelada' then 'cancelado'
    else 'nao_iniciado'
  end;

  insert into public.execution_records (user_id, scheduled_item_id, task_id, occurrence_id, outcome, actual_min, notes)
  values (uid, it.id, it.task_id, it.occurrence_id, p_outcome, p_actual_min, nullif(p_notes, ''));

  update public.scheduled_items set status = novo_status where id = it.id;

  if it.task_id is not null then
    if p_outcome = 'concluida' then
      update public.tasks set status = 'concluida', completed_at = now() where id = it.task_id;
    else
      -- Tarefa não concluída volta para a fila (histórico preservado).
      update public.tasks
         set status = 'na_fila',
             completed_at = null,
             times_postponed = times_postponed + case when p_outcome in ('adiada', 'nao_iniciada') then 1 else 0 end
       where id = it.task_id;
    end if;
    if p_outcome in ('concluida', 'parcial') and coalesce(p_actual_min, 0) > 0 then
      insert into public.task_sessions (user_id, task_id, scheduled_item_id, started_at, ended_at, minutes)
      values (uid, it.task_id, it.id, it.start_at, it.start_at + make_interval(mins => p_actual_min), p_actual_min);
    end if;
  end if;

  if it.occurrence_id is not null then
    update public.recurring_occurrences
       set status = case p_outcome
             when 'concluida' then 'concluida'
             when 'parcial' then 'parcial'
             when 'adiada' then 'adiada'
             when 'cancelada' then 'cancelada'
             else 'nao_iniciada'
           end,
           done_at = case when p_outcome = 'concluida' then now() else null end
     where id = it.occurrence_id;
  end if;
end;
$$;

-- ---------- Itens de dias anteriores: tarefas voltam para a fila ----------
create or replace function public.devolver_tarefas_vencidas(p_today date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  n integer;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  update public.tasks t
     set status = 'na_fila'
   where t.user_id = uid
     and t.status = 'agendada'
     and not exists (
       select 1 from public.scheduled_items s
        where s.task_id = t.id and s.status = 'planejado' and s.date >= p_today
     );
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.aprovar_proposta(uuid, text[]) from public, anon;
revoke all on function public.encaixar_tarefa(uuid, uuid, date, timestamptz, timestamptz) from public, anon;
revoke all on function public.desencaixar_item(uuid) from public, anon;
revoke all on function public.encaixar_ocorrencia(uuid, uuid, date, timestamptz, timestamptz) from public, anon;
grant execute on function public.encaixar_ocorrencia(uuid, uuid, date, timestamptz, timestamptz) to authenticated;
revoke all on function public.registrar_execucao(uuid, text, integer, text) from public, anon;
revoke all on function public.devolver_tarefas_vencidas(date) from public, anon;
grant execute on function public.aprovar_proposta(uuid, text[]) to authenticated;
grant execute on function public.encaixar_tarefa(uuid, uuid, date, timestamptz, timestamptz) to authenticated;
grant execute on function public.desencaixar_item(uuid) to authenticated;
grant execute on function public.registrar_execucao(uuid, text, integer, text) to authenticated;
grant execute on function public.devolver_tarefas_vencidas(date) to authenticated;
