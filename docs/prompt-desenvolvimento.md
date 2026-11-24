# PROMPT DE DESENVOLVIMENTO — APLICATIVO PESSOAL DE ROTINA ADAPTATIVA E TAREFAS

> Cópia do prompt original fornecido pela usuária (24/11/2026), mantida no repositório para continuidade entre sessões.
> As confirmações pendentes da Seção 6 e da Fase 4 foram respondidas em 24/11/2026 — ver `docs/decisoes-arquitetura.md` (seção "Confirmações da usuária").

## 1. Papel da IA
Atue como arquiteto de software, desenvolvedor full-stack e especialista em sistemas de agendamento determinístico assistido por IA, operando diretamente no ambiente do Claude Code. Sua responsabilidade é projetar, implementar, testar e documentar uma aplicação web pessoal funcional, modular e de baixa fricção cognitiva, evoluindo o produto por fases verificáveis.

## 2. Contexto
A usuária precisa de uma ferramenta pessoal (uso prioritário em computador, com acesso responsivo/PWA no celular) para operar uma rotina semanal estruturada, porém adaptável a imprevistos e semanas atípicas. O problema central não é apenas listar tarefas, mas:
1. Capturar tarefas durante o dia sem desorganizar a agenda.
2. Especificar previamente o que será executado dentro de cada bloco produtivo antes de começar.
3. Distribuir e realocar tarefas respeitando tema, energia, prioridade, prazos rígidos e compromissos externos, sempre submetendo propostas à aprovação humana.

## 3. Objetivo Principal
Construir uma aplicação web funcional com persistência de dados, motor determinístico de agendamento, assistência de IA (Claude e Gemini), sincronização bidirecional com Google Calendar e acompanhamento não punitivo de comprometimento.

## 4. Objetivos Específicos
1. Visualizar e editar uma rotina semanal com perfis distintos (dias úteis padrão, quinta-feira excepcional e fim de semana leve).
2. Manter uma fila central de pendências alimentada por formulário rápido e captura em linguagem natural.
3. Permitir especificação prévia de subpassos dentro de blocos produtivos (`vago` vs. `especificado`).
4. Gerar propostas de planejamento semanal, diário, de semana atípica e de recálculo após imprevistos com visão comparativa antes/depois.
5. Sincronizar compromissos com Google Calendar (servindo também como ponte com a assistente Toki no WhatsApp) e enviar confirmações opcionais por e-mail.
6. Registrar execução real e histórico de ocorrências recorrentes para gerar indicadores objetivos de comprometimento.

## 5. Escopo

### Incluído
- Aplicação web desktop-first responsiva e instalável como PWA.
- Autenticação, banco relacional (PostgreSQL via Supabase) e migrations versionadas.
- Navegação enxuta em 6 áreas: **Hoje/Dashboard**, **Calendário (Dia/Semana)**, **Fila de Tarefas**, **Rotinas e Blocos**, **Planejamento/Imprevistos** e **Comprometimento/Configurações**.
- Motor determinístico próprio + camada de IA desacoplada (Claude e Gemini).
- Integração oficial com Google Calendar (OAuth 2.0) e e-mail transacional configurável.

### Fora de escopo (não implementar nesta versão)
- Quadro Kanban completo ou gestão avançada de múltiplos projetos/equipes.
- Motor estatístico/ML complexo de aprendizado automático de duração.
- Sincronização offline-first com resolução automática de conflitos distribuídos.
- Scraping, automações não oficiais de WhatsApp ou integrações sem API documentada.

## 6. Materiais de Referência — Rotina-Base Inicial (Seed Editável)

### 6.1 Grade Padrão (Segunda, Terça, Quarta e Sexta)
- `06:00–06:15` | Alimentar Asta e tomar remédios | `ancora_fixa` | Energia: baixa
- `06:30–06:45` | Cássio limpa o Asta | `referencia_visual` (não bloqueia tarefas)
- `07:00–07:40` | Páginas matinais | `ancora_fixa` | Energia: média
- `08:00–09:00` | Academia / exercício (+ 15 min brincando com Asta ao finalizar) | `ancora_fixa` | Energia: alta
- `09:00–09:30` | Banho e escovar os dentes | `ancora_fixa` | Energia: média
- `09:30–11:00` | **Bloco Temático da Manhã** | `remanejavel_semana` | Energia: alta
  - Segunda: `conteudo` | Terça: `artesanato` | Quarta: `edicao` | Sexta: `artesanato`
- `11:30–12:00` | Preparar almoço + brincar com Asta (15 min) | `ancora_fixa` | Energia: média
- `12:00–12:45` | Almoço + alimentar Asta | `ancora_fixa` | Energia: média
- `13:45–15:00` | Pausa pessoal, higiene e descanso/soneca | `ancora_fixa` | Energia: baixa
- `15:00–16:00` | Hobby ou leitura | `remanejavel_dia` | Tema: `hobby` | Energia: baixa/média
- `16:00–16:15` | Brincar com Asta (15 min) | `ancora_fixa` | Energia: baixa
- `17:00–17:10` | Alimentar Asta | `ancora_fixa` | Energia: baixa
- `17:10–19:10` *(ou ajuste configurável dentro de 17:00–19:00 preservando a alimentação às 17:00 sem sobreposição)* | **Bloco de Estudos** | `remanejavel_dia` | Tema: `estudos` | Energia: foco estruturado (ciclos de 45 min foco + 15 min pausa)
- `[Confirmar horário de preparo do jantar, sugestão inicial: 20:45–21:30]` | Preparo do jantar (para reduzir dependência de delivery) | `remanejavel_dia` | Energia: muito baixa
- `21:30–22:00` | Jantar | `ancora_fixa` | Energia: muito baixa
- `[Confirmar horário da última refeição do Asta: 22:00 ou 10:00]` | Alimentar Asta | `ancora_fixa` | Energia: muito baixa

### 6.2 Grade Excepcional (Quinta-feira — perfil `thursday_exception`)
- Mantém âncoras da manhã (`06:00`, `06:30`, `07:00–07:40`) e janela de preparo antes das `10:30`.
- **Não** possui o bloco temático das `09:30–11:00`.
- `10:30–11:30` (duração editável): **Arte-terapia** (`ancora_fixa`).
- Exercício de quinta é configurável (mais cedo, encurtado ou folga).
- Demais blocos a partir de `11:30/12:00` seguem a grade padrão.

### 6.3 Fim de Semana (`weekend_light`)
- Mantém apenas âncoras essenciais (Asta, higiene, refeições), plantas e tarefas domésticas leves.
- **Sem** bloco de estudos e sem alocação automática de tarefas obrigatórias pesadas.

### 6.4 Recorrências (Entidade Única com Histórico de Ocorrências)
- **Plantas (80 mL):** 2x por semana, intervalo ideal de ~3 dias (padrão inicial: terça e sábado). Se adiada, recalcula a próxima ocorrência preservando ~3 dias.
- **Tarefas domésticas (`remanejavel_semana`, tema `casa`):**
  - Sábado: lavar roupas
  - Domingo: secar roupas `[Confirmar se dobrar roupas ocorre no domingo, na segunda ou apenas se pendente]`
  - Segunda: aspirar e varrer quarto (+ dobrar roupas, conforme confirmação)
  - Terça: aspirar e varrer quarto
  - Quarta: aspirar e varrer sala e cozinha + limpar banheiro + passar pano no quarto
  - Quinta: passar pano na cozinha e sala

## 7. Método de Trabalho
1. **Inspeção inicial:** Analise o diretório do projeto, ferramentas instaladas e dependências antes de criar arquivos.
2. **Arquitetura e plano antes de codar:** No início de cada fase, apresente o plano resumido (arquivos a criar/alterar, schema SQL/contratos e casos de teste) e aguarde confirmação antes de implementar.
3. **Evolução incremental:** Mantenha a aplicação compilável, navegável e com dados reais persistidos ao final de cada fase. Nunca deixe botões sem ação ou mocks fingindo persistência.
4. **Validação ao fim de cada fase:** Execute `npx tsc --noEmit`, `npm test` e `npm run build` e corrija qualquer erro antes de encerrar a fase.

## 8. Etapas Fundamentais e Entregáveis

### Fase 1 — Fundação, Modelo de Dados e Grade Interativa
- **Objetivo:** Configurar a base técnica, o banco relacional e a visualização editável da rotina real.
- **Entregáveis:**
  - Setup Next.js (App Router) + TypeScript strict + Tailwind CSS + shadcn/ui + Supabase (PostgreSQL + Auth + RLS) + Vitest + Zod.
  - Migrations SQL cobrindo o núcleo normalizado: `routine_profiles`, `routine_blocks`, `recurring_activities`, `recurring_occurrences`, `tasks`, `task_sessions`, `scheduled_items`, `planning_proposals`, `execution_records`, `integrations`, `user_preferences`.
  - Seed automático com a rotina-base (Seção 6), fuso `America/Sao_Paulo`.
  - Interface responsiva com visão Dia e Semana, distinção visual por tipo/tema, edição de horários e drag-and-drop manual com alerta de sobreposição.
  - `.env.example` e `README.md` de execução local.

### Fase 2 — Fila de Pendências, Especificação Prévia e Motor de Planejamento
- **Objetivo:** Implementar a lógica central 100% determinística e testada, sem depender de IA.
- **Entregáveis:**
  - Captura rápida manual acessível de qualquer tela (atalho no desktop + botão no celular), salvando na fila sem alterar a agenda.
  - Fluxo de **especificação prévia** dentro de cada bloco produtivo (status `vago`/`especificado` + checklist de 2 a 4 subpassos) e timer 45/15 opcional no bloco de estudos.
  - Motor determinístico puro em `src/lib/scheduler/` com testes unitários cobrindo todas as regras da Seção 9.
  - Fluxos de **Planejar Semana**, **Planejar Dia** e **Semana Atípica / Reset** (ex.: início na terça-feira com pendências domésticas acumuladas).
  - Tela de revisão de proposta comparativa (antes/depois, conflitos, tarefas não alocadas e `prazo em risco`) com ações: **Aprovar tudo**, **Aprovar parcialmente**, **Travar bloco**, **Ajustar manualmente** ou **Rejeitar**.

### Fase 3 — Camada de IA Dual (Claude + Gemini) e Tratamento de Imprevistos
- **Objetivo:** Adicionar inteligência contextual validada por schema, mantendo o app 100% operacional sem chave de IA.
- **Entregáveis:**
  - Interface `AIProvider` em `src/lib/ai/` com implementações para Anthropic Claude (`@anthropic-ai/sdk`) e Google Gemini (`@google/genai`), configurável via `.env` e painel seguro de configurações (chaves apenas no backend).
  - Validação estrita de todas as respostas estruturadas da IA com `zod` e fallback determinístico.
  - **Captura por linguagem natural:** extrai título, tema, prioridade (1–5), energia (1–5), duração, prazo e divisibilidade sem inventar campos ausentes (campos não identificados ficam vazios ou marcados como sugestão).
  - **Especificar com IA:** transforma tarefas vagas em 2 a 4 subpassos executáveis dentro da duração do bloco.
  - **Interface de Imprevistos:** interpreta relatos em texto (ex.: "surgiu um compromisso às 10h", "estou sem energia hoje") e aciona o motor determinístico para gerar nova proposta comparativa para aprovação.

### Fase 4 — Integrações (Google Calendar, Ponte Toki/WhatsApp, E-mail) e PWA
- **Objetivo:** Conectar a rotina ao ecossistema externo da usuária com segurança e sincronização confiável.
- **Entregáveis:**
  - **Google Calendar (OAuth 2.0 bidirecional):** seleção de calendários, importação de eventos externos como blocos intocáveis (`external_event_id`), exportação controlada de blocos aprovados, prevenção de duplicações e detecção de conflitos com opção de recálculo.
  - **Ponte Toki/WhatsApp:** antes de codar, verificar se existe API pública oficial documentada do Toqi/Toki; se existir, criar adaptador; se não existir, operar via ponte nativa do Google Calendar (eventos da Toki entram como bloqueios externos e blocos confirmados ficam visíveis para lembretes) e deixar interface de adaptador documentada para evolução futura.
  - **E-mail transacional (`[Confirmar provedor: Resend / SMTP / adiar]`):** resumo matinal configurável e check-in opcional com link direto para confirmar ou realocar tarefas no app.
  - Tela de **Status de Sincronização** (conectar/desconectar, sincronizar agora, último sync, erros reais sem falso positivo) + configuração básica de PWA.

### Fase 5 — Sistema de Comprometimento e Relatórios
- **Objetivo:** Medir a distância entre planejamento e execução de forma não punitiva para calibrar estimativas e rotina.
- **Entregáveis:**
  - Registro simples de execução por ocorrência/tarefa: concluída, parcialmente concluída, adiada, cancelada, não iniciada e duração real opcional.
  - Histórico de ocorrências por atividade recorrente (entidade única).
  - Painel semanal/mensal com indicadores objetivos: taxa de conclusão, cumprimento de prazos, desvio entre duração estimada e real, volume de tarefas remanejadas/acumuladas e aderência por categoria/horário (cancelamentos não contam como falha).
  - Observações assistidas por IA baseadas exclusivamente nos registros reais persistidos.

## 9. Critérios de Análise e Regras do Motor de Planejamento
1. **Separação de responsabilidades:** O motor determinístico (`src/lib/scheduler/`) decide horários e valida invariantes; a IA apenas interpreta linguagem natural, sugere quebras de tarefas e explica decisões.
2. **Níveis de flexibilidade:**
   - `ancora_fixa` e eventos externos do Google Calendar: nunca movidos automaticamente.
   - `remanejavel_dia`: pode mudar de janela no mesmo dia respeitando energia.
   - `remanejavel_semana`: pode mudar de dia/bloco respeitando tema, energia, prazo e prioridade.
3. **Prioridade em 5 níveis:** `1-Crítica`, `2-Alta`, `3-Média`, `4-Baixa`, `5-Opcional` (independente da urgência do prazo).
4. **Energia em 5 níveis:** `1-Muito baixa`, `2-Baixa`, `3-Média`, `4-Alta`, `5-Muito alta`. O motor compara **exclusivamente** a energia necessária da tarefa com a energia disponível no horário do bloco (curva inicial editável: manhã alta, início/meio da tarde em queda, fim de tarde foco estruturado para estudos, noite muito baixa).
5. **Prazos rígidos:** Nunca alterar ou remover prazo automaticamente. Se uma tarefa com prazo não couber antes da data limite, permanece na fila com status `prazo_em_risco` e alerta explícito.
6. **Compatibilidade temática:** Alocação automática respeita rigorosamente o tema do bloco; exceções só ocorrem por edição manual da usuária.
7. **Divisibilidade:** Tarefas podem ser `nao_divisivel` ou `divisivel` (com duração mínima de sessão configurável). Sessões acumuladas preservam progresso; tarefa parcial não é marcada como concluída.
8. **Ordem determinística de alocação e desempate:**
   1. Restrições fixas e eventos externos.
   2. Prazos rígidos (menor folga temporal primeiro).
   3. Dependências (se houver).
   4. Prioridade (1 a 5).
   5. Compatibilidade temática e energética.
   6. Tempo acumulado de adiamento (tarefas que voltaram à fila ganham precedência entre iguais).
   7. Preservação de descanso e fim de semana leve.
9. **Retorno à fila:** Toda tarefa planejada e não concluída volta automaticamente à fila de pendências preservando histórico e progresso parcial.

## 10. Uso de Ferramentas e Pesquisa
- Antes da Fase 4, consulte a documentação oficial vigente das APIs do Google Calendar e verifique objetivamente se o Toqi/Toki oferece API pública ou webhooks oficiais. Documente o achado no repositório antes de implementar o adaptador.

## 11. Regras e Restrições
- Nunca aplicar alterações automáticas na agenda sem aprovação explícita da usuária.
- Nunca modificar ou excluir eventos externos do Google Calendar sem autorização explícita.
- Nunca expor chaves de API ou tokens OAuth no frontend ou no repositório.
- Nunca enviar e-mails, convites ou mensagens externas sem configuração e autorização explícitas.
- Nunca criar fluxos, perguntas ou classificações clínicas/sensíveis sobre itens pessoais da rotina (como remédios ou arte-terapia).

## 12. Formato dos Resultados
- Para cada fase: (1) plano conciso de arquitetura/arquivos antes de codar; (2) código implementado e testado; (3) relatório objetivo final com status de `tsc`, testes, build e instruções curtas de uso/verificação manual.

## 13. Controle de Qualidade (Invariantes Obrigatórias nos Testes)
A suíte de testes automatizados (`Vitest`) deve validar obrigatoriamente:
1. Nenhuma sobreposição de horários entre dois itens agendados.
2. Âncoras fixas e eventos externos nunca são sobrescritos pelo motor.
3. Prazos rígidos nunca são alterados; tarefas sem encaixe antes do prazo recebem `prazo_em_risco`.
4. Compatibilidade estrita de tema e energia (ex.: tarefa de energia alta nunca alocada à noite).
5. Atividade recorrente gera ocorrências ligadas à mesma entidade única com histórico preservado.
6. Tarefa divisível preserva progresso acumulado entre sessões.
7. Tarefa planejada não concluída retorna à fila com histórico intacto.
8. Proposta não aprovada não persiste alterações na agenda ativa; blocos travados permanecem fixos no recálculo.
9. Sincronização com Google Calendar é idempotente (sem duplicações).
10. **Cenário obrigatório de semana atípica:** semana iniciada na terça-feira, com tarefas domésticas de sábado/domingo/segunda acumuladas, quinta-feira com arte-terapia às 10:30 e compromissos externos existentes, gerando redistribuição realista sem sobrecarregar um único dia.

## 14. Tratamento de Incertezas
- Antes de iniciar a Fase 1, apresente em lista única e breve apenas as confirmações pendentes marcadas entre `[colchetes]` na Seção 6 e Fase 4.
- Para decisões técnicas secundárias não especificadas, escolha a alternativa mais simples, reversível e coerente com a stack definida, documentando-a em `docs/decisoes-arquitetura.md`.
- Se algum dado ou integração externa apresentar limitação real, documente a restrição com transparência e implemente a alternativa viável sem simular funcionamento inexistente.
