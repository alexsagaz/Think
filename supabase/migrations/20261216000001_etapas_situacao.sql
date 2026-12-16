-- =====================================================================
-- Projetos de trabalho, Fase 1 (decisão 83): etapas, situação de
-- acompanhamento e campos de planejamento. Só acrescenta: nada é
-- renomeado ou removido. Para desfazer: supabase/rollback/.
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

-- ---------- Situação e campos de planejamento na tarefa ----------

alter table public.tasks
  add column follow_up_status text not null default 'nao_iniciada'
    check (follow_up_status in ('nao_iniciada', 'em_andamento', 'aguardando', 'bloqueada', 'concluida')),
  -- aguardando: quem, desde quando e quando cobrar
  add column waiting_for text check (char_length(waiting_for) between 1 and 80),
  add column waiting_since date,
  add column follow_up_on date,
  add column blocked_reason text check (char_length(blocked_reason) between 1 and 300),
  -- planejamento
  add column next_action text check (char_length(next_action) between 1 and 200),
  add column done_criteria text check (char_length(done_criteria) between 1 and 1000),
  add column wait_days smallint check (wait_days between 0 and 365),
  add column start_on date,
  add constraint tasks_aguardando_completo check (
    follow_up_status <> 'aguardando' or (waiting_for is not null and waiting_since is not null)
  );

-- Tarefas já concluídas começam com a situação concluída.
update public.tasks set follow_up_status = 'concluida' where status = 'concluida';

create index tasks_user_follow_up_idx on public.tasks (user_id, follow_up_on)
  where follow_up_status = 'aguardando' and follow_up_on is not null;

-- Coerência entre "concluída" (status) e a situação: um lugar só, porque a
-- conclusão acontece no app, na sessão de foco, no bloco livre e no
-- resultado de bloco.
create or replace function public.tasks_sincroniza_situacao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'concluida' then
      new.follow_up_status := 'concluida';
    elsif new.follow_up_status = 'concluida' then
      new.status := 'concluida';
      new.completed_at := coalesce(new.completed_at, now());
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'concluida' then
      new.follow_up_status := 'concluida';
    elsif old.status = 'concluida' and new.follow_up_status = 'concluida' then
      -- Desmarcou a conclusão: volta para não iniciada.
      new.follow_up_status := 'nao_iniciada';
    end if;
  elsif new.follow_up_status is distinct from old.follow_up_status then
    if new.follow_up_status = 'concluida' and new.status <> 'concluida' then
      new.status := 'concluida';
      new.completed_at := now();
    elsif old.follow_up_status = 'concluida' and new.status = 'concluida' then
      new.status := 'na_fila';
      new.completed_at := null;
    end if;
  end if;
  return new;
end;
$$;

create trigger tasks_sincroniza_situacao
before insert or update of status, follow_up_status on public.tasks
for each row execute function public.tasks_sincroniza_situacao();

-- ---------- Etapas (um nível só) ----------

create table public.task_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  estimated_min smallint check (estimated_min between 1 and 600),
  done boolean not null default false,
  position smallint not null default 0 check (position between 0 and 999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade
);

create index task_steps_task_idx on public.task_steps (task_id, position);

select public._aplicar_rls_padrao('task_steps');

-- Marcar uma etapa numa tarefa não iniciada deixa a tarefa em andamento.
create or replace function public.task_steps_inicia_tarefa()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.done and (tg_op = 'INSERT' or not old.done) then
    update public.tasks set follow_up_status = 'em_andamento'
     where id = new.task_id and follow_up_status = 'nao_iniciada';
  end if;
  return new;
end;
$$;

create trigger task_steps_inicia_tarefa
after insert or update of done on public.task_steps
for each row execute function public.task_steps_inicia_tarefa();

drop function public._aplicar_rls_padrao(text);
