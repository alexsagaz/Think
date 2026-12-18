-- =====================================================================
-- Projetos de trabalho, Fase 2 (decisão 83): dependências entre tarefas.
-- Só acrescenta: nada é renomeado ou removido. Para desfazer:
-- supabase/rollback/20261218000001_dependencias.down.sql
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

-- ---------- Aviso "Liberada" ----------

alter table public.tasks add column released_at timestamptz;

-- ---------- Dependências ----------

create table public.task_dependencies (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id uuid not null,
  depends_on_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (task_id, depends_on_id),
  constraint task_dependencies_sem_auto check (task_id <> depends_on_id),
  constraint task_dependencies_tarefa_fk foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade,
  constraint task_dependencies_depende_fk foreign key (depends_on_id, user_id) references public.tasks (id, user_id) on delete cascade
);

create index task_dependencies_depende_idx on public.task_dependencies (depends_on_id);

select public._aplicar_rls_padrao('task_dependencies');

-- Recusa ciclos em qualquer profundidade: a nova ligação task → depends_on
-- fecha um ciclo se depends_on já depende (direta ou indiretamente) de task.
create or replace function public.task_dependencies_sem_ciclo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    with recursive cadeia(id) as (
      select d.depends_on_id from public.task_dependencies d where d.task_id = new.depends_on_id
      union
      select d.depends_on_id from public.task_dependencies d join cadeia c on d.task_id = c.id
    )
    select 1 from cadeia where id = new.task_id
  ) then
    raise exception 'Isso criaria um ciclo: uma tarefa acabaria esperando por ela mesma.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger task_dependencies_sem_ciclo
before insert or update on public.task_dependencies
for each row execute function public.task_dependencies_sem_ciclo();

-- Copia a coluna antiga (vazia em produção em 16/12); ela fica sem uso.
insert into public.task_dependencies (user_id, task_id, depends_on_id)
select user_id, id, depends_on from public.tasks where depends_on is not null
on conflict do nothing;

-- Quando uma tarefa é concluída ou cancelada, as que dependiam dela e não
-- têm mais nenhuma dependência pendente ficam "liberadas". Se ela for
-- reaberta, o aviso das dependentes some.
create or replace function public.tasks_libera_dependentes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('concluida', 'cancelada') and old.status not in ('concluida', 'cancelada') then
    update public.tasks t
       set released_at = now()
     where t.id in (select d.task_id from public.task_dependencies d where d.depends_on_id = new.id)
       and t.status not in ('concluida', 'cancelada')
       and not exists (
         select 1 from public.task_dependencies d2
           join public.tasks p on p.id = d2.depends_on_id
          where d2.task_id = t.id and p.status not in ('concluida', 'cancelada')
       );
  elsif old.status in ('concluida', 'cancelada') and new.status not in ('concluida', 'cancelada') then
    update public.tasks t
       set released_at = null
     where t.released_at is not null
       and t.id in (select d.task_id from public.task_dependencies d where d.depends_on_id = new.id);
  end if;
  return null;
end;
$$;

create trigger tasks_libera_dependentes
after update of status on public.tasks
for each row execute function public.tasks_libera_dependentes();

drop function public._aplicar_rls_padrao(text);
