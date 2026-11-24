-- =====================================================================
-- Núcleo do modelo de dados — Rotina adaptativa
-- Fuso padrão: America/Sao_Paulo. Horários de modelo em `time` (hora local);
-- itens datados em `timestamptz`.
-- Tipos de valor como `text` + CHECK (mais simples de evoluir que enum).
-- Relações entre tabelas usam FK composta (id, user_id) para impedir que um
-- registro aponte para dados de outra usuária.
-- =====================================================================

-- ---------- Funções utilitárias ----------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Lista de dias ISO (1 = segunda … 7 = domingo) sem repetição.
create or replace function public.dias_semana_validos(d smallint[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select d is not null
     and d <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
     and cardinality(d) = (select count(distinct x) from unnest(d) as x);
$$;

-- ---------- Preferências ----------

create table public.user_preferences (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  timezone text not null default 'America/Sao_Paulo',
  energy_curve jsonb not null default '[]'::jsonb,
  study_focus_min smallint not null default 45 check (study_focus_min between 5 and 180),
  study_break_min smallint not null default 15 check (study_break_min between 0 and 60),
  default_min_session_min smallint not null default 30 check (default_min_session_min between 5 and 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_preferences_energy_curve_array check (jsonb_typeof(energy_curve) = 'array')
);

-- ---------- Perfis de rotina ----------

create table public.routine_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  name text not null check (char_length(name) between 1 and 80),
  weekdays smallint[] not null default '{}' check (public.dias_semana_validos(weekdays)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, key),
  unique (id, user_id)
);

-- Cada dia da semana pertence a no máximo um perfil da usuária.
create or replace function public.routine_profiles_dias_exclusivos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.routine_profiles p
    where p.user_id = new.user_id
      and p.id <> new.id
      and p.weekdays && new.weekdays
  ) then
    raise exception 'Cada dia da semana só pode pertencer a um perfil.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger routine_profiles_dias_exclusivos
before insert or update of weekdays on public.routine_profiles
for each row execute function public.routine_profiles_dias_exclusivos();

-- ---------- Blocos do modelo semanal ----------

create table public.routine_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  profile_id uuid not null,
  title text not null check (char_length(title) between 1 and 120),
  -- null = vale para todos os dias do perfil
  weekdays smallint[] check (weekdays is null or (cardinality(weekdays) >= 1 and public.dias_semana_validos(weekdays))),
  start_time time not null,
  end_time time not null,
  kind text not null check (kind in ('ancora_fixa', 'referencia_visual', 'remanejavel_dia', 'remanejavel_semana')),
  theme text check (theme in ('conteudo', 'artesanato', 'edicao', 'hobby', 'estudos', 'casa', 'pessoal')),
  energy_level smallint check (energy_level between 1 and 5),
  accepts_tasks boolean not null default false,
  active boolean not null default true,
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  constraint routine_blocks_horario check (end_time > start_time),
  foreign key (profile_id, user_id) references public.routine_profiles (id, user_id) on delete cascade
);

create index routine_blocks_user_profile_idx on public.routine_blocks (user_id, profile_id);

-- ---------- Atividades recorrentes (entidade única) ----------

create table public.recurring_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  theme text check (theme in ('conteudo', 'artesanato', 'edicao', 'hobby', 'estudos', 'casa', 'pessoal')),
  kind text not null check (kind in ('ancora_fixa', 'referencia_visual', 'remanejavel_dia', 'remanejavel_semana')),
  weekdays smallint[] not null default '{}' check (public.dias_semana_validos(weekdays)),
  times_per_week smallint check (times_per_week between 1 and 14),
  target_interval_days smallint check (target_interval_days between 1 and 60),
  duration_min smallint not null check (duration_min between 1 and 600),
  energy_level smallint check (energy_level between 1 and 5),
  notes text check (char_length(notes) <= 1000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.recurring_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  activity_id uuid not null,
  -- data prevista pela regra de recorrência (não muda quando a ocorrência é adiada)
  original_date date not null,
  -- data planejada atual
  planned_date date not null,
  status text not null default 'pendente'
    check (status in ('pendente', 'agendada', 'concluida', 'parcial', 'adiada', 'cancelada', 'nao_iniciada')),
  done_at timestamptz,
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (activity_id, original_date),
  unique (id, user_id),
  foreign key (activity_id, user_id) references public.recurring_activities (id, user_id) on delete cascade
);

create index recurring_occurrences_user_date_idx on public.recurring_occurrences (user_id, planned_date);

-- ---------- Tarefas (fila de pendências) ----------

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  notes text check (char_length(notes) <= 4000),
  theme text check (theme in ('conteudo', 'artesanato', 'edicao', 'hobby', 'estudos', 'casa', 'pessoal')),
  priority smallint not null default 3 check (priority between 1 and 5),
  energy_level smallint check (energy_level between 1 and 5),
  estimated_min smallint check (estimated_min between 1 and 1440),
  -- prazo rígido: nunca alterado automaticamente
  deadline_at timestamptz,
  divisibility text not null default 'nao_divisivel' check (divisibility in ('nao_divisivel', 'divisivel')),
  min_session_min smallint check (min_session_min between 5 and 600),
  status text not null default 'na_fila' check (status in ('na_fila', 'agendada', 'concluida', 'cancelada')),
  -- marcador: a tarefa continua na fila, mas não cabe antes do prazo
  prazo_em_risco boolean not null default false,
  times_postponed integer not null default 0 check (times_postponed >= 0),
  queued_at timestamptz not null default now(),
  depends_on uuid,
  source text not null default 'manual' check (source in ('manual', 'linguagem_natural')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  constraint tasks_sem_auto_dependencia check (depends_on is null or depends_on <> id),
  constraint tasks_sessao_minima check (divisibility = 'divisivel' or min_session_min is null),
  foreign key (depends_on, user_id) references public.tasks (id, user_id) on delete set null (depends_on)
);

create index tasks_user_status_idx on public.tasks (user_id, status);

-- ---------- Propostas de planejamento ----------

create table public.planning_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('semana', 'dia', 'semana_atipica', 'imprevisto')),
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovada', 'aprovada_parcial', 'rejeitada', 'expirada')),
  range_start date not null,
  range_end date not null,
  -- antes/depois, conflitos, não alocadas, prazos em risco
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  constraint planning_proposals_periodo check (range_end >= range_start)
);

-- ---------- Itens agendados (agenda ativa, datada) ----------

create table public.scheduled_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  source text not null check (source in ('rotina', 'tarefa', 'recorrencia', 'externo')),
  routine_block_id uuid,
  task_id uuid,
  occurrence_id uuid,
  proposal_id uuid,
  external_event_id text,
  external_calendar_id text,
  title text not null check (char_length(title) between 1 and 200),
  kind text not null check (kind in ('ancora_fixa', 'referencia_visual', 'remanejavel_dia', 'remanejavel_semana')),
  theme text check (theme in ('conteudo', 'artesanato', 'edicao', 'hobby', 'estudos', 'casa', 'pessoal')),
  locked boolean not null default false,
  status text not null default 'planejado'
    check (status in ('planejado', 'concluido', 'parcial', 'adiado', 'cancelado', 'nao_iniciado')),
  spec_status text not null default 'vago' check (spec_status in ('vago', 'especificado')),
  checklist jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- sincronização idempotente: um evento externo entra uma única vez
  unique (user_id, external_event_id),
  constraint scheduled_items_horario check (end_at > start_at),
  constraint scheduled_items_externo_com_id check (source <> 'externo' or external_event_id is not null),
  constraint scheduled_items_externo_intocavel check (source <> 'externo' or kind = 'ancora_fixa'),
  foreign key (routine_block_id, user_id) references public.routine_blocks (id, user_id) on delete set null (routine_block_id),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete set null (task_id),
  foreign key (occurrence_id, user_id) references public.recurring_occurrences (id, user_id) on delete set null (occurrence_id),
  foreign key (proposal_id, user_id) references public.planning_proposals (id, user_id) on delete set null (proposal_id)
);

create index scheduled_items_user_date_idx on public.scheduled_items (user_id, date);

-- ---------- Sessões de tarefas divisíveis ----------

create table public.task_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id uuid not null,
  scheduled_item_id uuid,
  started_at timestamptz not null,
  ended_at timestamptz,
  minutes integer not null default 0 check (minutes >= 0),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint task_sessions_periodo check (ended_at is null or ended_at >= started_at),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade,
  foreign key (scheduled_item_id, user_id) references public.scheduled_items (id, user_id) on delete set null (scheduled_item_id)
);

create index task_sessions_task_idx on public.task_sessions (task_id);

-- ---------- Registros de execução ----------

create table public.execution_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scheduled_item_id uuid,
  task_id uuid,
  occurrence_id uuid,
  outcome text not null check (outcome in ('concluida', 'parcial', 'adiada', 'cancelada', 'nao_iniciada')),
  actual_min integer check (actual_min >= 0),
  notes text check (char_length(notes) <= 1000),
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint execution_records_alvo check (num_nonnulls(scheduled_item_id, task_id, occurrence_id) >= 1),
  foreign key (scheduled_item_id, user_id) references public.scheduled_items (id, user_id) on delete cascade,
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade,
  foreign key (occurrence_id, user_id) references public.recurring_occurrences (id, user_id) on delete cascade
);

create index execution_records_user_recorded_idx on public.execution_records (user_id, recorded_at);

-- ---------- Integrações ----------
-- Somente configuração sem segredos. Tokens OAuth entram na Fase 4,
-- criptografados e acessíveis apenas pelo servidor.

create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  provider text not null check (provider in ('google_calendar', 'email', 'toki')),
  status text not null default 'desconectado' check (status in ('desconectado', 'conectado', 'erro')),
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- ---------- updated_at automático ----------

do $$
declare
  t text;
begin
  foreach t in array array[
    'user_preferences', 'routine_profiles', 'routine_blocks', 'recurring_activities',
    'recurring_occurrences', 'tasks', 'planning_proposals', 'scheduled_items',
    'task_sessions', 'execution_records', 'integrations'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_updated_at', t
    );
  end loop;
end;
$$;
