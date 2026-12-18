-- =====================================================================
-- Personal OS — Entrega 1a: horários em casa, cuidados e hábitos (07/12/2026)
-- Decisão 78 em docs/decisoes-arquitetura.md.
--
-- - horário padrão opcional em atividades recorrentes e hábitos;
-- - horário só do dia na ocorrência (vale mais que o padrão);
-- - cuidados = atividades recorrentes com tema `pessoal`.
-- =====================================================================

alter table public.recurring_activities add column preferred_time time;
alter table public.recurring_occurrences add column planned_time time;
alter table public.habits add column preferred_time time;

-- Atividades criadas pela tela de Casa antes desta entrega ficavam sem tema.
-- As que existem hoje sem tema são de higiene (dentes e banho): viram cuidados.
update public.recurring_activities set theme = 'pessoal' where theme is null and kind = 'remanejavel_semana';
