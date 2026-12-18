-- =====================================================================
-- Personal OS — Bloco livre no Foco (04/12/2026)
-- Decisão 77 em docs/decisoes-arquitetura.md.
--
-- - várias tarefas num bloco com cronômetro que conta para cima;
-- - ao encerrar, o tempo é dividido entre as tarefas como sessões `livre`
--   (contam no tempo da tarefa, mas não como foco);
-- - no máximo um bloco aberto e nunca junto com uma sessão de foco.
-- =====================================================================

create or replace function public._aplicar_rls_padrao(t text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t || '_dono_select', t);
  execute format('create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t || '_dono_insert', t);
  execute format('create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t || '_dono_update', t);
  execute format('create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t || '_dono_delete', t);
  execute format('revoke all on public.%I from anon', t);
  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
end;
$$;

-- ---------- Tipo da sessão ----------

alter table public.task_sessions
  add column kind text not null default 'foco' check (kind in ('foco', 'livre'));

-- ---------- Blocos livres ----------

create table public.free_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  minutes integer not null default 0 check (minutes >= 0),
  task_ids uuid[] not null check (cardinality(task_ids) between 1 and 10),
  done_ids uuid[] not null default '{}',
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint free_blocks_feitas_do_bloco check (done_ids <@ task_ids),
  constraint free_blocks_periodo check (ended_at is null or ended_at >= started_at)
);
select public._aplicar_rls_padrao('free_blocks');

create unique index free_blocks_um_aberto_idx on public.free_blocks (user_id) where ended_at is null;
create index free_blocks_user_started_idx on public.free_blocks (user_id, started_at);

/** Começa um bloco livre com as tarefas escolhidas. Devolve o id do bloco. */
create or replace function public.iniciar_bloco_livre(p_task_ids uuid[])
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  ids uuid[];
  novo uuid;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(distinct x), '{}') into ids from unnest(p_task_ids) as x where x is not null;
  if cardinality(ids) < 1 or cardinality(ids) > 10 then
    raise exception 'Escolha de 1 a 10 tarefas para o bloco.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.tasks t where t.id = any (ids) and t.user_id = uid and t.status in ('na_fila', 'agendada')) <> cardinality(ids) then
    raise exception 'Alguma tarefa não foi encontrada ou já foi encerrada.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.task_sessions s where s.user_id = uid and s.ended_at is null)
     or exists (select 1 from public.free_blocks b where b.user_id = uid and b.ended_at is null) then
    raise exception 'Já existe um foco ou bloco em andamento.' using errcode = 'P0001';
  end if;
  -- Mantém a ordem em que as tarefas foram escolhidas.
  insert into public.free_blocks (user_id, task_ids)
  values (uid, array(select x from unnest(p_task_ids) with ordinality as u(x, i) where x = any (ids) group by x order by min(i)))
  returning id into novo;
  return novo;
end;
$$;

/**
 * Encerra o bloco ("Voltei"). Minutos calculados no banco (limite de 12 h),
 * divididos em partes iguais entre as tarefas como sessões `livre`.
 * As tarefas marcadas são concluídas; as outras continuam como estavam.
 */
create or replace function public.encerrar_bloco_livre(p_block_id uuid, p_notes text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  b public.free_blocks%rowtype;
  fim timestamptz := now();
  mins integer;
  n integer;
  i integer := 0;
  tid uuid;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if p_notes is not null and char_length(p_notes) > 1000 then
    raise exception 'Anotações com no máximo 1000 caracteres.' using errcode = 'P0001';
  end if;

  select * into b from public.free_blocks where id = p_block_id and user_id = uid for update;
  if not found or b.ended_at is not null then
    raise exception 'Bloco não encontrado ou já encerrado.' using errcode = 'P0001';
  end if;

  mins := greatest(least(floor(extract(epoch from (fim - b.started_at)) / 60)::integer, 720), 0);
  if fim > b.started_at + make_interval(mins => 720) then
    fim := b.started_at + make_interval(mins => 720);
  end if;

  update public.free_blocks
     set ended_at = fim, minutes = mins, notes = nullif(btrim(coalesce(p_notes, '')), '')
   where id = b.id;

  -- Divide o tempo: as primeiras tarefas recebem o minuto que sobra da divisão.
  -- Só entram tarefas que ainda existem (uma apagada no meio do bloco fica de fora).
  n := cardinality(b.task_ids);
  foreach tid in array b.task_ids loop
    if exists (select 1 from public.tasks t where t.id = tid and t.user_id = uid) then
      insert into public.task_sessions (user_id, task_id, started_at, ended_at, minutes, kind)
      values (uid, tid, b.started_at, fim, mins / n + case when i < mins % n then 1 else 0 end, 'livre');
    end if;
    i := i + 1;
  end loop;

  update public.tasks set status = 'concluida', completed_at = now()
   where user_id = uid and id = any (b.done_ids) and status in ('na_fila', 'agendada');
  update public.scheduled_items set status = 'concluido'
   where user_id = uid and task_id = any (b.done_ids) and status = 'planejado';
  insert into public.execution_records (user_id, task_id, outcome, actual_min, notes)
  select uid, t.id, 'concluida', mins / n, 'Concluída num bloco livre.'
    from public.tasks t where t.user_id = uid and t.id = any (b.done_ids);

  return mins;
end;
$$;

/** Foco e bloco livre não andam juntos: o início do foco passa a checar os blocos. */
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
  if exists (select 1 from public.task_sessions s where s.user_id = uid and s.ended_at is null)
     or exists (select 1 from public.free_blocks b where b.user_id = uid and b.ended_at is null) then
    raise exception 'Já existe um foco ou bloco em andamento.' using errcode = 'P0001';
  end if;
  insert into public.task_sessions (user_id, task_id, started_at, planned_min, minutes)
  values (uid, p_task_id, now(), p_planned_min, 0)
  returning id into nova;
  return nova;
end;
$$;

revoke all on function public.iniciar_bloco_livre(uuid[]) from public, anon;
revoke all on function public.encerrar_bloco_livre(uuid, text) from public, anon;
grant execute on function public.iniciar_bloco_livre(uuid[]) to authenticated;
grant execute on function public.encerrar_bloco_livre(uuid, text) to authenticated;

drop function public._aplicar_rls_padrao(text);
