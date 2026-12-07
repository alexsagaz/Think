-- =====================================================================
-- Personal OS — Entrega 1b: cores (07/12/2026)
-- Decisão 79 em docs/decisoes-arquitetura.md.
--
-- - paleta maior e cor personalizada (#rrggbb) nas áreas;
-- - cor opcional nos projetos (sem cor, o projeto usa a da área).
-- =====================================================================

create or replace function public.cor_valida(c text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select c in (
    'terracota', 'salvia', 'ocre', 'ameixa', 'ardosia', 'petroleo', 'rosa', 'areia', 'musgo',
    'lavanda', 'ceu', 'menta', 'coral', 'vinho', 'grafite', 'pessego', 'azul', 'mostarda', 'verde'
  ) or c ~ '^#[0-9a-fA-F]{6}$'
$$;

alter table public.areas drop constraint areas_color_check;
alter table public.areas add constraint areas_color_check check (public.cor_valida(color));

alter table public.projects add column color text check (color is null or public.cor_valida(color));
