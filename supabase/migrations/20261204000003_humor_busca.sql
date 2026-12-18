-- =====================================================================
-- Personal OS — Entregas 1.3 e 1.4: humor e busca (04/12/2026)
-- Decisão 76 em docs/decisoes-arquitetura.md.
--
-- - registro de humor: um por dia, cinco níveis e nota opcional;
-- - busca de texto sem acento em notas, tarefas, projetos e lembretes
--   (prefixo pela configuração `simple` e radical pela `portuguese`).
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

-- ---------- Humor ----------

create table public.mood_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  -- 1 pesado, 2 cansativo, 3 ok, 4 bom, 5 ótimo
  mood smallint not null check (mood between 1 and 5),
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);
select public._aplicar_rls_padrao('mood_logs');

-- ---------- Busca ----------

create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
-- No Supabase isso já vale; repetido aqui para o banco de testes.
grant usage on schema extensions to authenticated;

-- `unaccent` não é imutável; este invólucro fixa o dicionário para poder ser usado em colunas geradas.
create or replace function public.sem_acento(t text)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, t)
$$;

create or replace function public.vetor_busca(principal text, resto text)
returns tsvector
language sql
immutable
parallel safe
set search_path = ''
as $$
  select setweight(to_tsvector('pg_catalog.simple'::regconfig, public.sem_acento(coalesce(principal, ''))), 'A')
      || setweight(to_tsvector('pg_catalog.portuguese'::regconfig, public.sem_acento(coalesce(principal, ''))), 'A')
      || setweight(to_tsvector('pg_catalog.simple'::regconfig, public.sem_acento(left(coalesce(resto, ''), 20000))), 'B')
      || setweight(to_tsvector('pg_catalog.portuguese'::regconfig, public.sem_acento(left(coalesce(resto, ''), 20000))), 'B')
$$;

alter table public.notes add column busca tsvector generated always as (public.vetor_busca(title, body || ' ' || coalesce(url, ''))) stored;
alter table public.tasks add column busca tsvector generated always as (public.vetor_busca(title, notes)) stored;
alter table public.projects add column busca tsvector generated always as (public.vetor_busca(name, coalesce(goal, '') || ' ' || coalesce(notes, ''))) stored;
alter table public.reminders add column busca tsvector generated always as (public.vetor_busca(title, null)) stored;

create index notes_busca_idx on public.notes using gin (busca);
create index tasks_busca_idx on public.tasks using gin (busca);
create index projects_busca_idx on public.projects using gin (busca);
create index reminders_busca_idx on public.reminders using gin (busca);

-- Busca da janela Ctrl/Cmd+K. Security invoker: o RLS de cada tabela vale aqui.
create or replace function public.buscar(p_texto text, p_limite integer default 20)
returns table (tipo text, id uuid, titulo text, detalhe text, relevancia real)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  termos text[];
  consulta tsquery;
begin
  termos := array(
    select t from unnest(regexp_split_to_array(lower(public.sem_acento(coalesce(p_texto, ''))), '[^a-z0-9]+')) as t
    where t <> '' limit 8
  );
  if coalesce(array_length(termos, 1), 0) = 0 then
    return;
  end if;
  -- Prefixo (enquanto digita) ou radical em português (singular/plural).
  consulta := to_tsquery('pg_catalog.simple'::regconfig, array_to_string(array(select t || ':*' from unnest(termos) as t), ' & '))
           || plainto_tsquery('pg_catalog.portuguese'::regconfig, array_to_string(termos, ' '));

  return query
  select r.tipo, r.id, r.titulo, r.detalhe, r.relevancia
  from (
    select 'nota'::text as tipo, n.id, n.title as titulo, n.kind as detalhe, ts_rank(n.busca, consulta) as relevancia
      from public.notes n where n.busca @@ consulta
    union all
    select 'tarefa', t.id, t.title, t.status, ts_rank(t.busca, consulta)
      from public.tasks t where t.busca @@ consulta and t.status <> 'cancelada'
    union all
    select 'projeto', p.id, p.name, p.status, ts_rank(p.busca, consulta)
      from public.projects p where p.busca @@ consulta
    union all
    select 'lembrete', m.id, m.title, m.remind_on::text, ts_rank(m.busca, consulta)
      from public.reminders m where m.busca @@ consulta
  ) as r
  order by r.relevancia desc, r.titulo
  limit least(greatest(coalesce(p_limite, 20), 1), 50);
end;
$$;

revoke all on function public.buscar(text, integer) from public, anon;
grant execute on function public.buscar(text, integer) to authenticated;

drop function public._aplicar_rls_padrao(text);
