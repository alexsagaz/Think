# CLAUDE.md — Instruções Personalizadas do Projeto

## 1. Idioma e Comunicação
- Comunique-se sempre em **Português (Brasil)**, com tom direto, claro e pragmático.
- Toda a interface do aplicativo, mensagens de erro, rótulos, datas e relatórios devem estar em **Português (Brasil)**, usando o fuso horário padrão `America/Sao_Paulo`.
- Evite jargões corporativos vazios, superlativos ou explicações excessivamente longas; priorize clareza operacional.

## 2. Forma de Trabalhar e Continuidade
- Separe rigorosamente **planejamento** de **implementação**: no início de cada etapa, apresente o plano resumido e aguarde confirmação explícita antes de alterar arquivos.
- Nunca avance automaticamente para a próxima fase sem aprovação da usuária.
- Quando a usuária fornecer novas regras, ajustes de rotina ou decisões posteriormente, atualize a documentação do projeto (`docs/decisoes-arquitetura.md` e `PROGRESS.md`) antes de alterar o código, mantendo coerência com as fases anteriores.
- Mantenha um arquivo `PROGRESS.md` enxuto na raiz registrando o que foi concluído, decisões tomadas e pendências reais.

## 3. Rigor Técnico e Arquitetura
- Use **Next.js (App Router) + TypeScript (`strict: true`) + Tailwind CSS + shadcn/ui + Supabase + Vitest + Zod**.
- Mantenha fronteiras limpas entre:
  - Regras puras de agendamento (`src/lib/scheduler/`) — sem chamadas de rede ou IA.
  - Camada de IA (`src/lib/ai/`) — atrás de uma interface agnóstica de provedor, com validação obrigatória via `zod`.
  - Acesso a dados e rotas (`src/lib/db/`, `src/app/api/`).
- Toda funcionalidade entregue deve ser real e persistida; nunca substitua lógica funcional por dados fictícios estáticos ou botões sem ação.
- Priorize simplicidade de manutenção e baixa fricção visual na interface (telas limpas, fáceis de escanear no desktop e confortáveis no celular).

## 4. Segurança, Privacidade e Neutralidade
- Chaves de API, tokens OAuth e credenciais devem ficar exclusivamente no servidor/variáveis de ambiente e documentados em `.env.example`.
- Dados só saem para serviços externos (IA, Google) quando a usuária aciona uma ação que precisa deles. A IA pode usar o contexto do app, inclusive registros pessoais, para responder ao que ela pediu.
- Registros pessoais (humor, saúde, diário) são funcionalidades desejadas (decisão de 04/12/2026). Trate-os com naturalidade e sem burocracia de privacidade além do básico (cada conta só vê os próprios dados). O app não faz diagnóstico nem apresenta correlação como causa.

## 5. Critérios de Incerteza e Validação
- Diferencie sempre fatos fornecidos pela usuária, hipóteses técnicas e limitações externas verificadas.
- Nunca invente endpoints, recursos de APIs de terceiros ou resultados de testes. Se algo falhar ou não puder ser verificado, reporte objetivamente a causa e proponha a alternativa viável.
- Antes de concluir qualquer fase ou alteração relevante, execute e reporte o resultado real de `npx tsc --noEmit`, `npm test` e `npm run build`.
