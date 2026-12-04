# Rotina — aplicativo pessoal de rotina adaptativa

Aplicação web pessoal para ver e ajustar uma rotina semanal com perfis (dias úteis, quinta-feira com arte-terapia, fim de semana leve). Ela também organiza tarefas, projetos, ideias, compras e lembretes por áreas da vida, e tem rituais de planejamento da semana e do dia.

**Estado atual: Personal OS — Etapa 1A** (performance, aba Execução com Pomodoro 45/15 e importação dos dados reais). O que já existe e o que falta está em [`PROGRESS.md`](PROGRESS.md), e as decisões técnicas estão em [`docs/decisoes-arquitetura.md`](docs/decisoes-arquitetura.md).

## Como acessar (uso diário)

Abra **<https://rotina-lemon-two.vercel.app>** no computador ou no celular e entre com o seu e-mail e senha. Para usar no celular como um app, adicione a página à tela inicial pelo menu do navegador.

**Navegação:** Hoje · Calendário · Entrada (caixa de entrada e triagem) · Tarefas e projetos (com Ideias, Compras e Lembretes) · Execução (foco 45/15) · Rotinas (com Áreas) · Planejamento (com Comprometimento).

**Captura:** use a barra do topo (ou a tecla **N**, ou o botão flutuante no celular).
- **Entrada livre:** manda o texto para a Caixa de entrada, para triar depois.
- **Tarefa, Projeto e Ideia:** abrem um formulário curto.

## Publicar uma nova versão (desenvolvimento)

O app está na Vercel (projeto "rotina", funções em `pdx1`), e o banco está no Supabase (`us-west-2`). As variáveis de ambiente ficam configuradas na Vercel. Para publicar a partir de uma cópia local já vinculada ao projeto (`vercel link`):

```bash
npx vercel deploy --prod
```

Migrations novas devem ser aplicadas no banco de produção antes do deploy que depende delas (SQL Editor ou `supabase db push`).

## Stack

Next.js 16 (App Router) · TypeScript (strict) · Tailwind CSS 4 · shadcn/ui · Supabase (PostgreSQL + Auth + RLS) · Vitest · Zod · dnd-kit.

## Requisitos

- Node.js 20.9 ou mais recente (testado com 22).
- Um projeto Supabase (o plano gratuito serve).
- Opcional, só para `npm run test:db`: PostgreSQL 15 ou mais recente local.

## Como rodar localmente

1. **Instale as dependências:** `npm install`.
2. **Crie o projeto no Supabase** em <https://supabase.com>.
3. **Aplique as migrations.** No painel do projeto, abra o **SQL Editor** e execute, nesta ordem, o conteúdo de:
   1. `supabase/migrations/20261124000001_nucleo.sql`
   2. `supabase/migrations/20261124000002_rls.sql`
   3. `supabase/migrations/20261124000003_rotina_base.sql`
   4. `supabase/migrations/20261126000001_fase2a.sql`
   5. `supabase/migrations/20261127000001_casa_manha.sql`
   6. `supabase/migrations/20261127000002_areas_captura.sql`
   7. `supabase/migrations/20261127000003_foco_semana.sql`
   8. `supabase/migrations/20261129000001_personal_os_1a.sql`

   Quem usa a CLI do Supabase pode fazer o mesmo com `supabase link` e `supabase db push`. **Não** aplique `supabase/tests/auth-shim.sql`: ele existe só para os testes locais.
4. **Configure a autenticação.** Em *Authentication → URL Configuration*:
   - defina o *Site URL* como `http://localhost:3000`;
   - adicione `http://localhost:3000/auth/confirm` às *Redirect URLs*.
5. **Crie o arquivo `.env.local`** a partir do `.env.example`:
   ```bash
   cp .env.example .env.local
   ```
   Preencha `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`. Em projetos com chaves legadas, use `SUPABASE_ANON_KEY`. **Nunca** use a chave `service_role`.
6. **Inicie o app:** `npm run dev` e abra <http://localhost:3000>.
7. **Crie a conta** em "Ainda não tenho conta" e confirme pelo link que chega por e-mail. No primeiro acesso, o app grava a rotina-base automaticamente.
8. **Recomendado:** depois de criar a sua conta, desative novos cadastros nas configurações de Auth do Supabase.

> As variáveis do Supabase são lidas **só no servidor, em tempo de execução**. Se você alterar o `.env.local`, basta reiniciar o servidor; não precisa refazer o build.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` / `npm start` | Build de produção e execução |
| `npx tsc --noEmit` | Verificação de tipos |
| `npm test` | Testes unitários (regras puras, rotina-base, validações) |
| `npm run test:db` | Testes de banco: migrations, RLS, restrições e funções SQL |

### Testes de banco (`npm run test:db`)

Esses testes rodam num PostgreSQL local comum. Eles usam uma réplica mínima do schema `auth` do Supabase, que fica em `supabase/tests/auth-shim.sql`. Cada execução cria um banco temporário e o apaga no fim.

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:db
```

Sem `TEST_DATABASE_URL`, o comando falha e explica o motivo. Ele não pula os testes em silêncio.

## Estrutura

```
src/
  app/                  rotas (App Router)
    (app)/              área autenticada: hoje/, calendario/, entrada/, tarefas/, projetos/, rotinas/, planejamento/, comprometimento/ e server actions
    entrar/             login e cadastro
    auth/confirm/       confirmação de e-mail
  components/
    calendar/           grade de tempo, cartões, formulário de bloco, legenda
    routines/           atribuição de dias e lista de blocos
    ui/                 componentes shadcn/ui
  lib/
    scheduler/          regras puras de agendamento (sem rede nem IA)
    seed/               rotina-base inicial (fonte única, validada e testada)
    db/                 acesso a dados + schemas zod
    supabase/           clientes do Supabase e proxy de sessão
  proxy.ts              renovação de sessão e proteção das rotas
supabase/
  migrations/           SQL versionado (tabelas, RLS, funções)
  tests/auth-shim.sql   réplica mínima do `auth`, só para testes locais
tests/db/               testes de banco (Vitest + pg)
docs/                   prompt de desenvolvimento e decisões de arquitetura
```

## Segurança

- Cada tabela tem RLS ativo, e a política é `user_id = auth.uid()`.
- As relações entre tabelas usam chave estrangeira composta (`id`, `user_id`). Assim, um registro não consegue apontar para dados de outra usuária.
- Usuários anônimos não têm acesso a nenhuma tabela.
- Chaves ficam apenas em variáveis de ambiente do servidor. O `.env.local` não é versionado.
