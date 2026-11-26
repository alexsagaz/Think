-- =====================================================================
-- Redesenho, entrega 2: áreas (etiquetas editáveis), Caixa de entrada e triagem,
-- projetos com status e objetivo, ideias, compras e lembretes.
-- A coluna `theme` antiga permanece só como histórico e para a conversão.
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

-- ---------- Áreas ----------

create table public.areas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  color text not null default 'areia'
    check (color in ('terracota', 'salvia', 'ocre', 'ameixa', 'ardosia', 'petroleo', 'rosa', 'areia', 'musgo')),
  icon text check (char_length(icon) <= 8),
  position smallint not null default 0,
  archived boolean not null default false,
  hidden_in_stats boolean not null default false,
  -- tema antigo de onde a área veio (para converter blocos e tarefas)
  legacy_theme text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, name)
);
select public._aplicar_rls_padrao('areas');

alter table public.routine_blocks add column area_id uuid;
alter table public.routine_blocks add constraint routine_blocks_area_fk
  foreign key (area_id, user_id) references public.areas (id, user_id) on delete set null (area_id);
alter table public.tasks add column area_id uuid;
alter table public.tasks add constraint tasks_area_fk
  foreign key (area_id, user_id) references public.areas (id, user_id) on delete set null (area_id);
alter table public.recurring_activities add column area_id uuid;
alter table public.recurring_activities add constraint recurring_activities_area_fk
  foreign key (area_id, user_id) references public.areas (id, user_id) on delete set null (area_id);

-- ---------- Projetos: status, objetivo, notas, área ----------

alter table public.projects
  add column status text not null default 'ativo' check (status in ('ideia', 'ativo', 'pausado', 'concluido')),
  add column goal text check (char_length(goal) <= 500),
  add column notes text check (char_length(notes) <= 4000),
  add column area_id uuid;
alter table public.projects add constraint projects_area_fk
  foreign key (area_id, user_id) references public.areas (id, user_id) on delete set null (area_id);

-- ---------- Ideias, compras, lembretes, caixa de entrada ----------

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  notes text check (char_length(notes) <= 4000),
  area_id uuid,
  status text not null default 'aberta' check (status in ('aberta', 'virou_tarefa', 'virou_projeto', 'arquivada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (area_id, user_id) references public.areas (id, user_id) on delete set null (area_id)
);
select public._aplicar_rls_padrao('ideas');

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select public._aplicar_rls_padrao('shopping_items');

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  remind_on date not null,
  remind_at time,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select public._aplicar_rls_padrao('reminders');
create index reminders_user_date_idx on public.reminders (user_id, remind_on);

create table public.inbox_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 1000),
  status text not null default 'nova' check (status in ('nova', 'triada', 'descartada')),
  result_type text check (result_type in ('tarefa', 'projeto', 'ideia', 'lembrete', 'compra')),
  result_id uuid,
  triaged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select public._aplicar_rls_padrao('inbox_items');
create index inbox_items_user_status_idx on public.inbox_items (user_id, status);

drop function public._aplicar_rls_padrao(text);

-- ---------- Áreas padrão e conversão dos temas (contas existentes) ----------

create or replace function public._areas_padrao()
returns table (area_name text, area_color text, area_legacy text, area_order smallint)
language sql
immutable
set search_path = ''
as $$
  values
    ('Casa', 'ocre', 'casa', 1::smallint),
    ('Relacionamentos', 'rosa', null, 2::smallint),
    ('Estudos', 'petroleo', 'estudos', 3::smallint),
    ('You Bloom', 'ameixa', null, 4::smallint),
    ('Artesanato', 'terracota', 'artesanato', 5::smallint),
    ('Criação de conteúdo', 'ardosia', 'conteudo', 6::smallint),
    ('Saúde mental', 'areia', null, 7::smallint),
    ('Saúde física', 'salvia', null, 8::smallint),
    ('Hobby', 'musgo', 'hobby', 9::smallint);
$$;

insert into public.areas (user_id, name, color, legacy_theme, position)
select u.user_id, d.area_name, d.area_color, d.area_legacy, d.area_order
from (select distinct user_id from public.routine_profiles) u
cross join public._areas_padrao() d
on conflict (user_id, name) do nothing;

-- Edição entra em "Criação de conteúdo".
update public.routine_blocks b set area_id = a.id
  from public.areas a
 where a.user_id = b.user_id and b.area_id is null
   and a.legacy_theme = case when b.theme = 'edicao' then 'conteudo' else b.theme end;
update public.tasks t set area_id = a.id
  from public.areas a
 where a.user_id = t.user_id and t.area_id is null
   and a.legacy_theme = case when t.theme = 'edicao' then 'conteudo' else t.theme end;
update public.recurring_activities r set area_id = a.id
  from public.areas a
 where a.user_id = r.user_id and r.area_id is null
   and a.legacy_theme = case when r.theme = 'edicao' then 'conteudo' else r.theme end;
update public.projects p set area_id = a.id
  from public.areas a
 where a.user_id = p.user_id and p.area_id is null
   and a.legacy_theme = case when p.theme = 'edicao' then 'conteudo' else p.theme end;

-- ---------- Seed: cria as áreas e liga blocos e recorrências ----------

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

  insert into public.areas (user_id, name, color, legacy_theme, position)
  select uid, d.area_name, d.area_color, d.area_legacy, d.area_order from public._areas_padrao() d
  on conflict (user_id, name) do nothing;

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
    values (uid, perfil ->> 'key', perfil ->> 'name', coalesce(public.jsonb_para_smallint_array(perfil -> 'weekdays'), '{}'))
    returning id into novo_perfil;

    for bloco in select value from jsonb_array_elements(coalesce(perfil -> 'blocks', '[]'::jsonb))
    loop
      insert into public.routine_blocks (
        user_id, profile_id, title, weekdays, start_time, end_time, kind, theme,
        energy_level, accepts_tasks, active, notes, is_habit, area_id
      ) values (
        uid, novo_perfil, bloco ->> 'title',
        public.jsonb_para_smallint_array(bloco -> 'weekdays'),
        (bloco ->> 'start_time')::time, (bloco ->> 'end_time')::time,
        bloco ->> 'kind', bloco ->> 'theme',
        (bloco ->> 'energy_level')::smallint,
        coalesce((bloco ->> 'accepts_tasks')::boolean, false),
        coalesce((bloco ->> 'active')::boolean, true),
        bloco ->> 'notes',
        coalesce((bloco ->> 'is_habit')::boolean, false),
        (select a.id from public.areas a where a.user_id = uid
           and a.legacy_theme = case when bloco ->> 'theme' = 'edicao' then 'conteudo' else bloco ->> 'theme' end)
      );
    end loop;
  end loop;

  for rec in select value from jsonb_array_elements(coalesce(payload -> 'recurring', '[]'::jsonb))
  loop
    insert into public.recurring_activities (
      user_id, title, theme, kind, weekdays, times_per_week, target_interval_days,
      duration_min, energy_level, notes, area_id
    ) values (
      uid, rec ->> 'title', rec ->> 'theme', rec ->> 'kind',
      coalesce(public.jsonb_para_smallint_array(rec -> 'weekdays'), '{}'),
      (rec ->> 'times_per_week')::smallint, (rec ->> 'target_interval_days')::smallint,
      (rec ->> 'duration_min')::smallint, (rec ->> 'energy_level')::smallint, rec ->> 'notes',
      (select a.id from public.areas a where a.user_id = uid and a.legacy_theme = rec ->> 'theme')
    );
  end loop;

  return true;
end;
$$;

-- ---------- Criar projeto com primeiros passos ----------

create or replace function public.criar_projeto(p_name text, p_area_id uuid, p_goal text, p_steps text[])
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  novo uuid;
  passo text;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.projects where user_id = uid and name = trim(p_name)) then
    raise exception 'Já existe um projeto com esse nome.' using errcode = 'P0001';
  end if;
  insert into public.projects (user_id, name, area_id, goal, status)
  values (uid, trim(p_name), p_area_id, nullif(trim(coalesce(p_goal, '')), ''), 'ativo')
  returning id into novo;
  foreach passo in array coalesce(p_steps, '{}')
  loop
    if char_length(trim(passo)) > 0 then
      insert into public.tasks (user_id, title, project_id, area_id, source)
      values (uid, left(trim(passo), 200), novo, p_area_id, 'manual');
    end if;
  end loop;
  return novo;
end;
$$;

-- ---------- Triagem da caixa de entrada ----------
-- p_type: tarefa | projeto | ideia | lembrete | compra | descartar
-- p_data: campos do tipo (títulos, área, prazo, data do lembrete, passos…)
create or replace function public.triar_item(p_item_id uuid, p_type text, p_data jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  it public.inbox_items%rowtype;
  titulo text;
  novo uuid;
  area uuid := nullif(p_data ->> 'area_id', '')::uuid;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  select * into it from public.inbox_items where id = p_item_id and user_id = uid for update;
  if not found then
    raise exception 'Item não encontrado.' using errcode = 'P0001';
  end if;
  if it.status <> 'nova' then
    raise exception 'Este item já foi triado.' using errcode = 'P0001';
  end if;
  titulo := left(trim(coalesce(nullif(p_data ->> 'title', ''), it.text)), 200);

  if p_type = 'descartar' then
    update public.inbox_items set status = 'descartada', triaged_at = now() where id = it.id;
    return null;
  elsif p_type = 'tarefa' then
    insert into public.tasks (user_id, title, area_id, project_id, estimated_min, energy_level, deadline_at, notes, source)
    values (
      uid, titulo, area,
      nullif(p_data ->> 'project_id', '')::uuid,
      nullif(p_data ->> 'estimated_min', '')::smallint,
      nullif(p_data ->> 'energy_level', '')::smallint,
      case when nullif(p_data ->> 'deadline', '') is null then null
           else ((p_data ->> 'deadline') || 'T23:59:00-03:00')::timestamptz end,
      case when titulo <> it.text then it.text else null end,
      'manual'
    ) returning id into novo;
  elsif p_type = 'projeto' then
    novo := public.criar_projeto(
      titulo, area, p_data ->> 'goal',
      array(select jsonb_array_elements_text(coalesce(p_data -> 'steps', '[]'::jsonb)))
    );
  elsif p_type = 'ideia' then
    insert into public.ideas (user_id, title, area_id, notes)
    values (uid, left(titulo, 300), area, case when titulo <> it.text then it.text else null end)
    returning id into novo;
  elsif p_type = 'lembrete' then
    if nullif(p_data ->> 'remind_on', '') is null then
      raise exception 'Informe a data do lembrete.' using errcode = 'P0001';
    end if;
    insert into public.reminders (user_id, title, remind_on, remind_at)
    values (uid, titulo, (p_data ->> 'remind_on')::date, nullif(p_data ->> 'remind_at', '')::time)
    returning id into novo;
  elsif p_type = 'compra' then
    insert into public.shopping_items (user_id, title) values (uid, titulo) returning id into novo;
  else
    raise exception 'Tipo inválido.' using errcode = 'P0001';
  end if;

  update public.inbox_items
     set status = 'triada', result_type = p_type, result_id = novo, triaged_at = now()
   where id = it.id;
  return novo;
end;
$$;

revoke all on function public.criar_projeto(text, uuid, text, text[]) from public, anon;
revoke all on function public.triar_item(uuid, text, jsonb) from public, anon;
grant execute on function public.criar_projeto(text, uuid, text, text[]) to authenticated;
grant execute on function public.triar_item(uuid, text, jsonb) to authenticated;
