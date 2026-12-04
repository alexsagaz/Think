-- =====================================================================
-- Personal OS — Fase 2.1: rotina por capacidade (04/12/2026)
-- Decisões 70, 73 e 74 em docs/decisoes-arquitetura.md.
--
-- - compromissos com data e hora na agenda por data (scheduled_items);
-- - capacidade do dia (folga, leve, normal, cheio) e minutos de cada nível;
-- - plano do dia: tarefas da fila com data (e horário opcional);
-- - hábitos com meta semanal e marcação por dia;
-- - dados da usuária: blocos antigos desativados (reversível), perfil novo
--   "Semana flexível" com a âncora Trabalho de segunda a sábado, 08:00–14:00.
-- =====================================================================

-- Ajudante temporário de RLS (mesmo padrão da migration de áreas; removido no fim).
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

-- ---------- Compromissos (âncoras com data) ----------

alter table public.scheduled_items drop constraint scheduled_items_source_check;
alter table public.scheduled_items add constraint scheduled_items_source_check
  check (source in ('rotina', 'tarefa', 'recorrencia', 'externo', 'compromisso'));
alter table public.scheduled_items add column notes text check (char_length(notes) <= 1000);


-- ---------- Capacidade ----------

alter table public.user_preferences
  add column capacity_light_min smallint not null default 60 check (capacity_light_min between 0 and 960),
  add column capacity_normal_min smallint not null default 150 check (capacity_normal_min between 0 and 960),
  add column capacity_full_min smallint not null default 240 check (capacity_full_min between 0 and 960),
  add column default_capacity text not null default 'normal'
    check (default_capacity in ('folga', 'leve', 'normal', 'cheio'));

create table public.day_capacity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  level text not null check (level in ('folga', 'leve', 'normal', 'cheio')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);
select public._aplicar_rls_padrao('day_capacity');

-- ---------- Plano do dia ----------

alter table public.tasks
  add column planned_for date,
  add column planned_time time,
  add column plan_position smallint not null default 0,
  add constraint tasks_horario_com_data check (planned_time is null or planned_for is not null);

create index tasks_user_planned_idx on public.tasks (user_id, planned_for) where planned_for is not null;

-- ---------- Hábitos ----------

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  target_per_week smallint not null default 3 check (target_per_week between 1 and 7),
  area_id uuid,
  active boolean not null default true,
  position smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (area_id, user_id) references public.areas (id, user_id) on delete set null (area_id)
);
select public._aplicar_rls_padrao('habits');

create table public.habit_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  habit_id uuid not null,
  date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (habit_id, date),
  foreign key (habit_id, user_id) references public.habits (id, user_id) on delete cascade
);
select public._aplicar_rls_padrao('habit_checks');
create index habit_checks_user_date_idx on public.habit_checks (user_id, date);

-- ---------- Configuração flexível para quem já tem rotina ----------
-- Idempotente: só age em quem ainda não tem o perfil "semana_flexivel".

create or replace function public._aplicar_rotina_flexivel(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  pid uuid;
begin
  if exists (select 1 from public.routine_profiles where user_id = p_user and key = 'semana_flexivel') then
    return;
  end if;

  update public.routine_blocks set active = false where user_id = p_user and active;
  update public.routine_profiles set weekdays = '{}' where user_id = p_user;

  insert into public.routine_profiles (user_id, key, name, weekdays)
  values (p_user, 'semana_flexivel', 'Semana flexível', '{1,2,3,4,5,6,7}')
  returning id into pid;

  insert into public.routine_blocks (user_id, profile_id, title, weekdays, start_time, end_time, kind, accepts_tasks, active)
  values (p_user, pid, 'Trabalho', '{1,2,3,4,5,6}', '08:00', '14:00', 'ancora_fixa', false, true);

  insert into public.habits (user_id, title, target_per_week, area_id, position)
  select p_user, h.title, h.target, (select a.id from public.areas a where a.user_id = p_user and a.name = h.area), h.pos
  from (values
    ('Páginas matinais', 5::smallint, 'Saúde mental', 1::smallint),
    ('Academia / exercício', 3::smallint, 'Saúde física', 2::smallint)
  ) as h (title, target, area, pos);

  insert into public.user_preferences (user_id) values (p_user) on conflict (user_id) do nothing;
end;
$$;

revoke all on function public._aplicar_rotina_flexivel(uuid) from public, anon, authenticated;

do $$
declare
  r record;
begin
  for r in select distinct user_id from public.routine_profiles loop
    perform public._aplicar_rotina_flexivel(r.user_id);
  end loop;
end;
$$;

drop function public._aplicar_rls_padrao(text);
