# PROGRESS

## Fase 1 — Fundação, modelo de dados e grade interativa ✅ (24/11/2026)

**Concluído**
- **Base do projeto:** Next.js 16 + TS strict + Tailwind 4 + shadcn/ui + Supabase + Vitest + Zod.
- **Migrations** com as 11 tabelas do núcleo, RLS em todas, FK composta por usuária e as funções `aplicar_rotina_base`, `atribuir_dia_perfil` e `dividir_bloco`.
- **Rotina-base** gravada automaticamente no primeiro acesso, com as confirmações da usuária aplicadas.
- **Telas:**
  - Hoje: bloco atual, próximo bloco e grade do dia.
  - Calendário: Dia e Semana, com arrastar e soltar, alerta de sobreposição e criação/edição de blocos.
  - Rotinas: perfil de cada dia, blocos por perfil (ativar, editar, excluir), recorrências e curva de energia (as duas só leitura).
- **Login** por e-mail e senha, com confirmação de e-mail.
- **Testes:** 46 unitários (`npm test`) e 18 de banco (`npm run test:db`), incluindo RLS.

**No ar (26/11/2026):** <https://rotina-lemon-two.vercel.app> (Vercel + Supabase).
- O teste completo no endereço público passou: cadastro, rotina-base, alerta de sobreposição, arrastar "só às segundas" com persistência, edição, ativar/desativar e sair.
- Nenhuma página fica mais larga que a tela em celulares de 320 e 390 px.
- As contas de teste foram apagadas depois do teste.

**Pendências reais**
- **Conta da usuária:** ela cria a própria conta no app; em seguida, desativo novos cadastros.
- **Provedor de e-mail:** decisão adiada para a Fase 4.
- **Região do banco:** avaliar migrar para São Paulo (`sa-east-1`) se o app parecer lento.
- **Lacunas para a Fase 2** (detalhes em `docs/decisoes-arquitetura.md`): janelas para tarefas domésticas (tema `casa`) e faixa de energia 5.

## Próximas fases
- Fase 2 — Fila de pendências, especificação prévia e motor de planejamento.
- Fase 3 — IA (Claude + Gemini) e imprevistos.
- Fase 4 — Google Calendar, ponte Toki, e-mail e PWA.
- Fase 5 — Comprometimento e relatórios.
