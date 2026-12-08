-- =====================================================================
-- Pacote 3, Roda da vida (decisão 81): subáreas, notas de 1 a 10 por
-- semana e por mês, plano do mês e mesclar áreas.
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

-- ---------- Subáreas (um nível só) ----------

alter table public.areas
  add column parent_id uuid,
  add constraint areas_parent_fk foreign key (parent_id, user_id) references public.areas (id, user_id) on delete set null (parent_id),
  add constraint areas_parent_nao_ela_mesma check (parent_id is null or parent_id <> id);

create index areas_parent_idx on public.areas (parent_id) where parent_id is not null;

/** Garante um nível só: a mãe não pode ter mãe, e quem tem filhas não vira subárea. */
create or replace function public.areas_um_nivel()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.parent_id is not null then
    if exists (select 1 from public.areas where id = new.parent_id and parent_id is not null) then
      raise exception 'A área-mãe não pode ser uma subárea.' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.areas where parent_id = new.id) then
      raise exception 'Uma área com subáreas não pode virar subárea.' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger areas_um_nivel before insert or update of parent_id on public.areas
  for each row execute function public.areas_um_nivel();

-- ---------- Notas por área ----------

create table public.area_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  area_id uuid not null,
  period text not null check (period in ('semana', 'mes')),
  period_start date not null,
  score smallint not null check (score between 1 and 10),
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, area_id, period, period_start),
  foreign key (area_id, user_id) references public.areas (id, user_id) on delete cascade,
  constraint area_scores_inicio check (
    (period = 'semana' and extract(isodow from period_start) = 1)
    or (period = 'mes' and extract(day from period_start) = 1)
  )
);

select public._aplicar_rls_padrao('area_scores');
create index area_scores_user_period_idx on public.area_scores (user_id, period, period_start);

-- ---------- Plano do mês ----------

create table public.month_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month_start date not null check (extract(day from month_start) = 1),
  focus_area_ids uuid[] not null default '{}' check (cardinality(focus_area_ids) <= 3),
  focus_project_ids uuid[] not null default '{}' check (cardinality(focus_project_ids) <= 3),
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, month_start)
);

select public._aplicar_rls_padrao('month_plans');

-- ---------- Mesclar áreas ----------

/**
 * Passa tudo da área de origem para a de destino e arquiva a origem.
 * Nada é apagado: só as notas da origem que colidem com notas do destino
 * no mesmo período ficam com a origem (arquivada). Devolve quantos itens mudaram.
 */
create or replace function public.mesclar_area(p_origem uuid, p_destino uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_total integer := 0;
  v_n integer;
begin
  if p_origem = p_destino then
    raise exception 'Escolha outra área para mesclar.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.areas where id = p_origem) or not exists (select 1 from public.areas where id = p_destino) then
    raise exception 'Área não encontrada.' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.areas where id = p_destino and parent_id = p_origem) then
    raise exception 'Não dá para mesclar uma área numa subárea dela.' using errcode = 'check_violation';
  end if;

  update public.tasks set area_id = p_destino where area_id = p_origem; get diagnostics v_n = row_count; v_total := v_total + v_n;
  update public.projects set area_id = p_destino where area_id = p_origem; get diagnostics v_n = row_count; v_total := v_total + v_n;
  update public.habits set area_id = p_destino where area_id = p_origem; get diagnostics v_n = row_count; v_total := v_total + v_n;
  update public.recurring_activities set area_id = p_destino where area_id = p_origem; get diagnostics v_n = row_count; v_total := v_total + v_n;
  update public.routine_blocks set area_id = p_destino where area_id = p_origem; get diagnostics v_n = row_count; v_total := v_total + v_n;
  update public.ideas set area_id = p_destino where area_id = p_origem; get diagnostics v_n = row_count; v_total := v_total + v_n;
  update public.notes set area_id = p_destino where area_id = p_origem; get diagnostics v_n = row_count; v_total := v_total + v_n;

  update public.week_plans
    set focus_area_ids = array(select distinct unnest(array_replace(focus_area_ids, p_origem, p_destino)))
    where p_origem = any (focus_area_ids);
  update public.month_plans
    set focus_area_ids = array(select distinct unnest(array_replace(focus_area_ids, p_origem, p_destino)))
    where p_origem = any (focus_area_ids);

  update public.area_scores s set area_id = p_destino
    where s.area_id = p_origem
      and not exists (
        select 1 from public.area_scores d
        where d.area_id = p_destino and d.period = s.period and d.period_start = s.period_start
      );

  -- Subáreas da origem passam para o destino (se o destino for de primeiro nível).
  update public.areas set parent_id = case when (select parent_id from public.areas where id = p_destino) is null then p_destino else null end
    where parent_id = p_origem;

  -- O tema antigo (ex.: casa) acompanha a área, para a casa sem área continuar contando no lugar certo.
  update public.areas d set legacy_theme = o.legacy_theme
    from public.areas o
    where d.id = p_destino and o.id = p_origem and d.legacy_theme is null;

  update public.areas set archived = true, parent_id = null, legacy_theme = null where id = p_origem;
  return v_total;
end;
$$;

revoke all on function public.mesclar_area(uuid, uuid) from public, anon;
grant execute on function public.mesclar_area(uuid, uuid) to authenticated;

drop function public._aplicar_rls_padrao(text);
