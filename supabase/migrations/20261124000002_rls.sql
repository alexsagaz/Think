-- =====================================================================
-- Row Level Security: cada usuária só enxerga e altera os próprios dados.
-- =====================================================================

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
    execute format('alter table public.%I enable row level security', t);

    execute format(
      'create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)',
      t || '_dono_select', t
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)',
      t || '_dono_insert', t
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_dono_update', t
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)',
      t || '_dono_delete', t
    );

    -- Defesa em profundidade: anônimos não acessam nada; autenticadas só via RLS.
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;
