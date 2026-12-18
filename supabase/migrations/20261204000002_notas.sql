-- =====================================================================
-- Personal OS — Entrega 1.5: captura universal e notas (04/12/2026)
-- Decisões 64 e 68 em docs/decisoes-arquitetura.md.
--
-- - notas em Markdown (tipos: nota, ideia, link e pensamento);
-- - as ideias passam a ser notas do tipo "ideia" (dados migrados; a tabela
--   antiga fica só como histórico);
-- - tabela de ligações genérica (nota, tarefa, projeto);
-- - Caixa de entrada: arquivar e "manter como nota".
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

-- ---------- Notas ----------

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 100000),
  kind text not null default 'nota' check (kind in ('nota', 'ideia', 'link', 'pensamento')),
  url text check (url is null or char_length(url) <= 2000),
  area_id uuid,
  status text not null default 'ativa' check (status in ('ativa', 'arquivada')),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (area_id, user_id) references public.areas (id, user_id) on delete set null (area_id)
);
select public._aplicar_rls_padrao('notes');
create index notes_user_updated_idx on public.notes (user_id, updated_at desc);

-- Ideias viram notas do tipo "ideia" (decisão 68).
insert into public.notes (user_id, title, body, kind, area_id, status, created_at, updated_at)
select user_id, left(title, 200), coalesce(notes, ''), 'ideia', area_id,
       case when status = 'aberta' then 'ativa' else 'arquivada' end, created_at, updated_at
from public.ideas;

-- ---------- Ligações genéricas ----------

create table public.links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_type text not null check (from_type in ('nota', 'tarefa', 'projeto')),
  from_id uuid not null,
  to_type text not null check (to_type in ('nota', 'tarefa', 'projeto')),
  to_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, from_type, from_id, to_type, to_id),
  constraint links_sem_auto_ligacao check (not (from_type = to_type and from_id = to_id))
);
select public._aplicar_rls_padrao('links');
create index links_from_idx on public.links (user_id, from_type, from_id);
create index links_to_idx on public.links (user_id, to_type, to_id);

-- Ligações não apontam para o vazio: somem junto com o registro.
create or replace function public.apagar_ligacoes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  tipo text := tg_argv[0];
begin
  delete from public.links
   where user_id = old.user_id
     and ((from_type = tipo and from_id = old.id) or (to_type = tipo and to_id = old.id));
  return old;
end;
$$;

create trigger notes_apagar_ligacoes after delete on public.notes for each row execute function public.apagar_ligacoes('nota');
create trigger tasks_apagar_ligacoes after delete on public.tasks for each row execute function public.apagar_ligacoes('tarefa');
create trigger projects_apagar_ligacoes after delete on public.projects for each row execute function public.apagar_ligacoes('projeto');

-- Só liga registros que existem e são da própria usuária.
create or replace function public.ligacao_valida()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ok boolean;
begin
  foreach ok in array array[
    case new.from_type
      when 'nota' then exists (select 1 from public.notes where id = new.from_id and user_id = new.user_id)
      when 'tarefa' then exists (select 1 from public.tasks where id = new.from_id and user_id = new.user_id)
      else exists (select 1 from public.projects where id = new.from_id and user_id = new.user_id) end,
    case new.to_type
      when 'nota' then exists (select 1 from public.notes where id = new.to_id and user_id = new.user_id)
      when 'tarefa' then exists (select 1 from public.tasks where id = new.to_id and user_id = new.user_id)
      else exists (select 1 from public.projects where id = new.to_id and user_id = new.user_id) end
  ] loop
    if not ok then
      raise exception 'Registro para ligar não encontrado.' using errcode = 'P0001';
    end if;
  end loop;
  return new;
end;
$$;

create trigger links_valida before insert or update on public.links for each row execute function public.ligacao_valida();

-- ---------- Caixa de entrada ----------

alter table public.inbox_items drop constraint inbox_items_status_check;
alter table public.inbox_items add constraint inbox_items_status_check check (status in ('nova', 'triada', 'descartada', 'arquivada'));
alter table public.inbox_items drop constraint inbox_items_result_type_check;
alter table public.inbox_items add constraint inbox_items_result_type_check
  check (result_type in ('tarefa', 'projeto', 'ideia', 'lembrete', 'compra', 'nota'));
-- Ideias triadas antes desta entrega apontavam para `ideas`; a ligação antiga deixa de valer.
update public.inbox_items set result_id = null where result_type = 'ideia';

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
  elsif p_type = 'arquivar' then
    update public.inbox_items set status = 'arquivada', triaged_at = now() where id = it.id;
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
  elsif p_type in ('ideia', 'nota') then
    insert into public.notes (user_id, title, body, kind, area_id)
    values (uid, titulo, case when titulo <> it.text then it.text else '' end, p_type, area)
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

drop function public._aplicar_rls_padrao(text);
