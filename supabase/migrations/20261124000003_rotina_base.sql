-- =====================================================================
-- Funções de escrita atômica (SECURITY INVOKER: o RLS continua valendo).
-- =====================================================================

-- Converte um array JSON de números em smallint[] (null se o valor for null).
create or replace function public.jsonb_para_smallint_array(v jsonb)
returns smallint[]
language sql
immutable
set search_path = ''
as $$
  select case
    when v is null or jsonb_typeof(v) = 'null' then null
    else array(select (x)::smallint from jsonb_array_elements_text(v) as x)
  end;
$$;

-- Grava a rotina-base (perfis, blocos, recorrências e preferências) numa única
-- transação. Idempotente: se a usuária já tem algum perfil, não faz nada e
-- retorna false.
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

  -- Serializa chamadas simultâneas da mesma usuária.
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
        energy_level, accepts_tasks, active, notes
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
        bloco ->> 'notes'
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

-- Atribui um dia da semana a um perfil, removendo-o dos demais perfis da usuária.
create or replace function public.atribuir_dia_perfil(p_weekday smallint, p_profile_id uuid)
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
  if p_weekday is null or p_weekday not between 1 and 7 then
    raise exception 'Dia da semana inválido.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.routine_profiles where id = p_profile_id and user_id = uid) then
    raise exception 'Perfil não encontrado.' using errcode = 'P0001';
  end if;

  update public.routine_profiles
     set weekdays = array_remove(weekdays, p_weekday)
   where user_id = uid
     and id <> p_profile_id
     and p_weekday = any (weekdays);

  update public.routine_profiles
     set weekdays = (select array_agg(d order by d) from unnest(array_append(weekdays, p_weekday)) as d)
   where id = p_profile_id
     and user_id = uid
     and not (p_weekday = any (weekdays));
end;
$$;

-- Move um bloco só em um dia da semana. Se o bloco vale para mais de um dia,
-- cria uma cópia para aquele dia (com o novo horário) e retira o dia do original.
-- Retorna o id do bloco que ficou com o novo horário.
create or replace function public.dividir_bloco(p_block_id uuid, p_weekday smallint, p_start time, p_end time)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  b public.routine_blocks%rowtype;
  dias_perfil smallint[];
  dias_bloco smallint[];
  dias_efetivos smallint[];
  novo_id uuid;
begin
  if uid is null then
    raise exception 'É preciso estar autenticada.' using errcode = 'P0001';
  end if;
  if p_end <= p_start then
    raise exception 'O fim precisa ser depois do início.' using errcode = 'P0001';
  end if;

  select * into b from public.routine_blocks where id = p_block_id and user_id = uid for update;
  if not found then
    raise exception 'Bloco não encontrado.' using errcode = 'P0001';
  end if;

  select weekdays into dias_perfil from public.routine_profiles where id = b.profile_id;
  dias_bloco := coalesce(b.weekdays, dias_perfil);
  dias_efetivos := array(select d from unnest(dias_bloco) as d where d = any (dias_perfil) order by d);

  if not (p_weekday = any (dias_efetivos)) then
    raise exception 'Este bloco não vale para o dia escolhido.' using errcode = 'P0001';
  end if;

  if cardinality(dias_efetivos) = 1 then
    update public.routine_blocks set start_time = p_start, end_time = p_end where id = b.id;
    return b.id;
  end if;

  update public.routine_blocks
     set weekdays = array(select d from unnest(dias_bloco) as d where d <> p_weekday order by d)
   where id = b.id;

  insert into public.routine_blocks (
    user_id, profile_id, title, weekdays, start_time, end_time, kind, theme,
    energy_level, accepts_tasks, active, notes
  ) values (
    uid, b.profile_id, b.title, array[p_weekday], p_start, p_end, b.kind, b.theme,
    b.energy_level, b.accepts_tasks, b.active, b.notes
  )
  returning id into novo_id;

  return novo_id;
end;
$$;

revoke all on function public.aplicar_rotina_base(jsonb) from public, anon;
revoke all on function public.atribuir_dia_perfil(smallint, uuid) from public, anon;
revoke all on function public.dividir_bloco(uuid, smallint, time, time) from public, anon;
grant execute on function public.aplicar_rotina_base(jsonb) to authenticated;
grant execute on function public.atribuir_dia_perfil(smallint, uuid) to authenticated;
grant execute on function public.dividir_bloco(uuid, smallint, time, time) to authenticated;
