-- =====================================================================
-- Redesenho, entrega 3: foco da semana (ritual "Planejar a semana").
-- =====================================================================

create table public.week_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week_start date not null,
  focus_project_ids uuid[] not null default '{}',
  focus_area_ids uuid[] not null default '{}',
  note text check (char_length(note) <= 1000),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start),
  constraint week_plans_segunda check (extract(isodow from week_start) = 1)
);

alter table public.week_plans enable row level security;
create policy week_plans_dono_select on public.week_plans for select to authenticated using ((select auth.uid()) = user_id);
create policy week_plans_dono_insert on public.week_plans for insert to authenticated with check ((select auth.uid()) = user_id);
create policy week_plans_dono_update on public.week_plans for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy week_plans_dono_delete on public.week_plans for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.week_plans from anon;
grant select, insert, update, delete on public.week_plans to authenticated;
create trigger week_plans_updated_at before update on public.week_plans
for each row execute function public.set_updated_at();
