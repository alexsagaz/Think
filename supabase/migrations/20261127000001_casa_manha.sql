-- =====================================================================
-- Blocos Casa pela manhã (decisão da usuária, 27/11/2026):
--   dias úteis 07:40–08:00 (perfil padrão e quinta) e fim de semana 09:30–11:00.
-- O bloco existente (11:00–11:30) é movido, não apagado, para preservar vínculos.
-- =====================================================================

-- Perfil padrão: move o bloco Casa existente.
update public.routine_blocks b
   set start_time = '07:40', end_time = '08:00'
  from public.routine_profiles p
 where b.profile_id = p.id
   and p.key = 'standard'
   and b.theme = 'casa'
   and b.title = 'Casa'
   and b.start_time = '11:00';

-- Quinta e fim de semana: cria se ainda não existir bloco Casa no perfil.
insert into public.routine_blocks (
  user_id, profile_id, title, weekdays, start_time, end_time, kind, theme, energy_level, accepts_tasks, notes
)
select p.user_id, p.id, 'Casa', null,
       case when p.key = 'weekend_light' then '09:30'::time else '07:40'::time end,
       case when p.key = 'weekend_light' then '11:00'::time else '08:00'::time end,
       'remanejavel_dia', 'casa', 3, true,
       'Tarefas de casa recorrentes (plantas, roupas, limpeza).'
from public.routine_profiles p
where p.key in ('thursday_exception', 'weekend_light')
  and not exists (
    select 1 from public.routine_blocks b where b.profile_id = p.id and b.theme = 'casa'
  );
