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
- **Provedor de e-mail:** decisão adiada para a Fase 4.
- **Região do banco:** avaliar migrar para São Paulo (`sa-east-1`) se o app parecer lento.
- **Lacunas para a Fase 2** (detalhes em `docs/decisoes-arquitetura.md`): janelas para tarefas domésticas (tema `casa`) e faixa de energia 5.

## Fase 2A — Do repositório ao dia ✅ (26/11/2026, no ar)

**Concluído**
- **Fila de tarefas:** tema, projeto, prioridade, energia, duração, prazo e divisibilidade. Filtros, "a completar", e concluir, editar ou excluir.
- **Captura rápida** em qualquer tela: botão "Capturar", botão flutuante no celular e tecla N.
- **Atividade do bloco por data:** atividade livre, até 4 passos e tarefas da fila encaixadas, com sugestões compatíveis (tema, energia e tempo livre). Os estados "vago" e "especificado" aparecem no Hoje e no Calendário.
- **Bloco Casa** (11:00–11:30, dias úteis; movido para a manhã na 2A.2) e **Planejar semana** com proposta e aprovação total ou parcial.
  - Mostra o que fica "sem horário" e o motivo.
  - Dá para encaixar à mão em qualquer horário livre.
  - As plantas respeitam o intervalo.
- **Registro de execução:** feito, parcial, adiar, não fiz e cancelar. Tarefa não concluída volta para a fila com o histórico.
- **Itens de dias anteriores sem registro:** aparecem no Hoje.
- **Comprometimento:** planejado × feito, por tema, hábitos (páginas matinais e academia) e histórico da casa.
- **Navegação com 6 áreas**, com barra inferior no celular.
- **Testes:** 70 unitários e 26 de banco, incluindo as invariantes 1, 2, 4, 5, 6, 7 e 8. Teste completo no endereço público passou, e nenhuma das 7 telas transborda no celular (320 e 390 px).
- Migration aplicada em produção. Os dados existentes da usuária ficaram intactos (bloco Casa e hábitos acrescentados).
- Novos cadastros desativados: só a conta da usuária existe.

**Pendências reais**
- **Usar 1 ou 2 semanas** antes de decidir a 2B (encaixe automático da fila, semana atípica, imprevistos e cronômetro 45/15).
- **Tempo de casa:** os blocos Casa somam 120 min por semana, e a casa pede cerca de 210 min. Avaliar no uso se vale criar mais blocos Casa.
- **Provedor de e-mail** (Fase 4) e **região do banco** (avaliar São Paulo).

## Fase 2A.2 — Redesenho ✅ (26/11/2026, no ar)

**Concluído**
- **Entrega 1, estética "caderno de ateliê":** papel quente, títulos com serifa (Newsreader) e cor da área só em ponto ou fio lateral. As Rotinas viraram uma linha do tempo por perfil, dividida em manhã, tarde e noite.
- **Bloco Casa de manhã:** 07:40–08:00 nos dias úteis e 09:30–11:00 no sábado e no domingo. O bloco das 11:00 saiu.
- **Entrega 2:**
  - **Áreas** como etiquetas editáveis, que substituem os temas. "Conteúdo" e "Edição" viraram "Criação de conteúdo".
  - **Captura em 4 modos:** entrada livre, tarefa, projeto e ideia.
  - **Caixa de entrada** com triagem por perguntas fixas.
  - **Páginas próprias** para projetos (status, objetivo, passos e notas), ideias, compras e lembretes. Os lembretes aparecem no Hoje.
- **Entrega 3:**
  - **Planejamento** em 4 passos: revisar, foco da semana, distribuir com a carga de cada dia, e Casa.
  - **"Plano do dia"** no Hoje, com aviso quando o dia passa da capacidade.
  - **"Encerrar o dia"**, que manda o que ficou de volta para a fila.
- **Testes:** 78 unitários e 32 de banco. O teste completo no endereço público passou, sem erros no console e sem transbordar em 320 e 390 px.
- **Produção:** migrations aplicadas (18 tabelas). Os 51 blocos da usuária ficaram intactos, as contas de teste foram apagadas e os cadastros fechados.

**Pendências reais**
- **Usar 1 ou 2 semanas** antes de decidir a 2B (encaixe automático) e a IA na triagem (Fase 3, precisa de chave de API).
- **Lembretes:** avisos no celular só chegam com o PWA (Fase 4).
- **Provedor de e-mail** (Fase 4) e **região do banco** (avaliar São Paulo).

**Decisões:** 45 a 50 em `docs/decisoes-arquitetura.md`.

## Personal OS — Etapa 1A ✅ (29/11/2026, no ar)

**Objetivo:** usar o app de verdade a partir de segunda-feira (30/11/2026), mais rápido, com os dados reais e com a aba Execução.

**Feito**
- **Planilha de levantamento** no Google Drive da usuária: uma aba por área, com gatilhos de memória.
- **Decisões 51 a 60** registradas (roteiro, performance, Pomodoro, importação, navegação, região, energia 5, segundo cérebro e direção visual).
- **Performance** (decisão 53):
  - a sessão é conferida no servidor sem ir ao Supabase (`getClaims`), e o contexto da página não faz consultas;
  - cada página faz **uma rodada** de consultas em paralelo (antes: até 6 em sequência);
  - a rotina-base só é gravada se estiver vazia, e a manutenção da fila roda uma vez por dia;
  - as ações usam `refresh()` (só a tela atual), no lugar de invalidar o app inteiro;
  - **resposta imediata** em: registro de execução, concluir/voltar/excluir tarefa, lembretes, compras, ideias, ativar bloco, arrastar bloco e captura;
  - tela de carregamento nas rotas, sinal de carregando no menu e relógio do "agora" no navegador;
  - registro de tempo `[perf]` nos logs da Vercel para medir em produção.
- **Aba Execução** (decisão 54): escolha da tarefa (agenda de hoje e fila, com projeto e sessões), timer 45/15 editável, pausa automática, som suave opcional, subpassos, interrupções, anotações, encerrar com ou sem concluir, descartar, progresso do projeto e sessões do dia.
- **Energia 5** em 08:00–09:30 (decisão 58).
- **Testes:** 98 unitários e 38 de banco. A tela Execução foi conferida numa prévia local, com dados de exemplo:
  - não transborda em 320 e 390 px;
  - ao iniciar, a tela muda em ~70 ms mesmo com o servidor atrasado em 2 s;
  - se o servidor recusar, a tela volta sozinha ao estado anterior.

**Limitação da medição**
- Não houve medição de tempo em produção antes das mudanças. A criação de uma conta de teste com a chave de administrador foi bloqueada pelo ambiente de desenvolvimento.
- **Medida estrutural:**
  - um clique no Hoje fazia ~9 consultas em sequência;
  - agora faz 2 rodadas: a ação e uma rodada de recarga em paralelo.
- Os tempos reais vêm dos logs `[perf]` assim que o app for usado.

**Encerrada em 04/12/2026.** A importação pela planilha foi substituída pela captura direta (decisão 65). O roteiro 1B–1D deu lugar ao do prompt mestre (decisão 61).

## Personal OS — Fase 0: auditoria ✅ (04/12/2026)
- Diagnóstico do app, mapa do que preservar e do que rever, arquitetura funcional e técnica, proposta visual e plano em 9 fases (0 a 8).
- **Acervo encontrado no Drive:** o projeto You Bloom que roda no computador da usuária (manual v1.3.1, tokens, fontes próprias, catálogo, geradores de carrossel e Reels, plano do Ciclo 2).
- **Respostas da usuária:**
  - privacidade simplificada (decisão 62);
  - visual mais próximo das referências (decisão 66);
  - Personal OS como fonte da verdade do editorial (decisão 63);
  - sai a planilha (decisão 65);
  - protótipo primeiro, mas com pressa para ter o app pronto (decisão 67).

## Personal OS — Fase 1: estrutura e visual (em andamento)
- **1.1 Protótipo navegável** ✅ aprovado pela usuária ("perfeito, segue").
- **1.2 Visual no app** ✅ (04/12):
  - paleta nova, fonte Figtree e botões e cartões arredondados;
  - barra lateral escura agrupada no computador;
  - barra inferior no celular com a captura no centro e o menu "Mais".
  - Testes: tsc, 98 unitários e build passaram.
- A Visão geral, a busca e a captura universal mudaram de lugar na fila (decisão 72).
- **1.5 Captura universal e notas** ✅ (04/12, decisão 75):
  - tela **Notas** (`/notas`): busca, filtro por tipo (nota, ideia, link, pensamento, arquivadas) e por área, notas fixadas no topo;
  - **editor** (`/notas/[id]`): Markdown com "Escrever" e "Ver", salvamento automático, fixar, arquivar, exportar `.md`, excluir, "virar tarefa" e "virar projeto";
  - **ligações** entre nota, tarefa e projeto, visíveis dos dois lados. O projeto mostra as notas dele e cria nota já ligada;
  - as **ideias viraram notas** (a aba Ideias de Tarefas leva para Notas);
  - **captura**: novo modo Nota (endereço web vira link);
  - **triagem**: "nota" e "arquivar", com os arquivados no fim da Caixa de entrada e a opção de voltar;
  - migração `20261204000002_notas.sql` aplicada em produção e conferida (tabelas, 8 políticas, 4 gatilhos, triagem nova);
  - testes: tsc ok, 113 unitários, 45 de banco e build ok. Prévia sem transbordar em 320, 390 e 1280 px;
  - falta: anexos (foto e arquivo), com o Storage.
- **1.3 e 1.4 Visão geral, humor e busca** ✅ (04/12, decisão 76):
  - **Visão geral** (`/visao-geral`) é a tela inicial, no desenho do protótipo e com dados reais. Cartões: Agora, Pede a sua atenção, Como está o dia?, Foco da semana, Tarefas de hoje (com marcar feito), Em andamento, Capturas recentes, minicalendário do mês e Linha do dia;
  - **humor**: tabela `mood_logs`, com um toque por dia em cinco rostinhos, nota opcional e a semana em rostinhos;
  - **busca `Ctrl/Cmd+K`** (também `/` e o botão do topo):
    - procura em notas, tarefas, projetos e lembretes, sem acento, por prefixo e por plural;
    - também lista telas e ações rápidas;
  - **barra do celular** como no protótipo: Início, Hoje, captura, Notas e Mais;
  - **correção:** o prazo das tarefas era lido em UTC e aparecia um dia depois no Hoje, em Planejar, na lista e no formulário. Ainda não havia tarefas com prazo, então nenhum dado foi afetado;
  - migração `20261204000003_humor_busca.sql` aplicada e conferida em produção (políticas, `unaccent`, 4 colunas e 4 índices de busca, `buscar` só para usuária logada);
  - testes: tsc ok, 122 unitários, 47 de banco e build ok. Prévia sem transbordar em 320, 390, 1280 e 1536 px.

## Personal OS — Fase 2: rotina por capacidade (04/12/2026, no ar)
- **Confirmado pela usuária (04/12):** trabalho de segunda a sábado, das 08:00 às 14:00; os blocos antigos saem e entra a configuração por capacidade (decisão 70).
- **2.1 Rotina flexível e Hoje novo** ✅
  - Migration `20261204000001_rotina_flexivel` aplicada em produção:
    - os 50 blocos antigos foram desligados, não apagados; os 3 perfis antigos ficaram sem dias;
    - perfil "Semana flexível" com a âncora Trabalho de seg a sáb, 08:00–14:00;
    - hábitos iniciais: páginas matinais 5× e academia 3× (hipótese, decisão 73);
    - novas tabelas `habits`, `habit_checks` e `day_capacity`, com RLS;
    - compromissos na agenda por data.
  - **Hoje:** "agora" entre as âncoras, compromissos, plano do dia com capacidade (folga, leve, normal ou cheio) e barra de carga, puxar da fila, tarefa nova direto no plano, horário opcional, focar (abre a aba Foco na tarefa), "Para decidir", hábitos da semana, casa quando vence e lembretes.
  - **Rotina** virou configuração: capacidade, hábitos, âncoras, casa e plantas (agora editáveis) e áreas. A rotina antiga fica guardada num quadro fechado.
  - **Tarefas e projetos:** "encaixar num bloco" virou "planejar para um dia".
- **2.2 Planejar a semana** ✅: resumo da semana anterior, foco da semana e os 7 dias com nível de capacidade, carga, âncoras e tempo de casa; tarefas por dia e a fila sem dia. Substitui o ritual de 4 passos (decisão 72). O Comprometimento passou a ler o plano do dia e os hábitos novos.
- **Testes:** tsc ok, 107 unitários, 42 de banco e build ok. Prévia local com dados de exemplo, sem transbordar em 320, 390 e 1280 px.
- **Bloco livre no Foco** ✅ (04/12, decisão 77): várias tarefas num bloco só, cronômetro que conta para cima, marcar cada tarefa, aviso do próximo compromisso e "Voltei". O tempo vai para as tarefas, mas não conta como foco.
- **1a Horários, cuidados e voz** ✅ (07/12, decisão 78):
  - **Cuidados** (banho, dentes, skincare) ficam ao lado da Casa, em Rotinas, e o cartão do Hoje virou "Casa e cuidados". Dentes e banho já passaram para Cuidados;
  - **horário**: padrão opcional em casa, cuidados e hábitos. No Hoje, tocar no relógio troca o horário só daquele dia. O que tem horário entra na Linha do dia e no "Depois" da Visão geral;
  - **ditado por voz** (microfone do navegador, sem IA) na captura, na nova nota e no editor de nota;
  - testes: tsc ok, 136 unitários, 51 de banco e build ok.
- **1b Humor, cores e mover para projeto** ✅ (07/12, decisão 79):
  - **histórico de humor** em `/humor` (menu Vida): mês em carinhas, tocar num dia para marcar, trocar, apagar ou escrever nota; contagem do mês e notas;
  - **cores**: 19 cores prontas e "Escolher outra cor" (qualquer cor) para áreas; projetos podem ter cor própria ou usar a da área;
  - **mover para projeto**: botão de pasta na tarefa, com "Sem projeto";
  - testes: tsc ok, 138 unitários, 52 de banco e build ok. Migration de cores aplicada em produção.
- **2 Agenda** ✅ (08/12, decisão 80):
  - Calendário com visão **Mês**: cada dia mostra compromissos, tarefas e lembretes (pontinhos no celular, texto no computador) e uma faixa quando o ritmo do dia é diferente do padrão;
  - **painel do dia** (toque num dia do mês ou na faixa de dias das visões Dia e Semana): ritmo, compromissos (criar e excluir), tarefas (criar, puxar da fila, concluir, tirar do dia) e lembretes;
  - setas, "Hoje" e "Ir para data" nas três visões;
  - testes: tsc ok, 147 unitários, 52 de banco e build ok. Sem migration.
- **3 Roda da vida** ✅ (08/12, decisão 81):
  - **áreas mescladas** em produção: Criatividade, Casa e cuidado, Relacionamentos, Trabalho/sustento, Finanças, Projetos (com You Bloom e Criação de conteúdo como subáreas), Estudos e Saúde. Hobby e Saúde mental foram mescladas e arquivadas; nada foi apagado. A tela de Áreas ganhou área-mãe e "Mesclar em…";
  - **Planejar** em três abas: Dia (painel do dia), Semana (com "Como foi a semana passada", nota de 1 a 10 por área) e Mês (avaliação do mês passado, foco do mês e mês a mês);
  - **tempo por área**: foco + bloco livre + casa/cuidados concluídos, com tarefas concluídas e hábitos marcados; subárea soma na mãe;
  - página **Roda da vida** (menu Vida): última avaliação do mês em roda, tempo dos últimos 30 dias e histórico mês a mês e semana a semana;
  - testes: tsc ok, 156 unitários, 56 de banco e build ok. Migration aplicada em produção.
- **5 IA** ✅ no código (08/12, decisão 82), falta a chave:
  - provedor Gemini atrás de uma interface própria (`src/lib/ai/`), toda resposta validada com zod;
  - **"Completar com IA"** no formulário de tarefa: sugere área, projeto, duração, prioridade, energia e prazo, com o motivo e "Desfazer". Só preenche o formulário;
  - **"Organizar com IA"** na captura: separa o texto (digitado ou ditado) em tarefa, compromisso, lembrete, compra ou nota e pergunta o que falta em cada um. Você responde, revisa e salva; nada é salvo sem você;
  - vai para a IA só o texto, a data de hoje e os nomes das áreas e projetos;
  - teste real com a chave: modelo confirmado; o schema da captura foi simplificado depois de o Gemini recusá-lo; o 503 de "alta demanda" do Google é frequente, então o app tenta de novo uma vez e avisa com clareza;
  - testes: tsc ok, 171 unitários, 56 de banco e build ok. Sem migration.
- **Fila nova (decisão 78):** 1a horários, cuidados e voz ✅ → 1b humor, cores e mover para projeto ✅ → 2 agenda ✅ → 3 roda da vida ✅ → 5 IA ✅ (falta a chave). O 4 (roteiro) saiu (decisão 79).
- **Projetos de trabalho (decisão 83):** Fase 0 diagnóstico ✅ → Fase 1 etapas, situação e planejamento (código pronto e testado localmente; migração `20261216000001_etapas_situacao` aplicada em produção em 16/12; preview aprovado e publicado em produção em 18/12) → Fase 2 dependências (código pronto e testado localmente; migração `20261218000001_dependencias` aplicada e publicada em produção em 18/12) → Fase 3 importação (código pronto e testado localmente; migração `20261218000002_importacao` aplicada em produção em 18/12; aguardando teste no preview) → Fase 4 casa e cuidados no dia.
- A fila combinada na decisão 72 terminou. Próximo passo: a usuária usar e dizer o que falta. Depois, a Fase 3 (segundo cérebro).

**Pendências reais**
- ~~Token de gerenciamento do Supabase~~: renovado pela usuária em 04/12.
- **`GEMINI_API_KEY` na Vercel** (Settings → Environment Variables) e novo deploy. Sem ela, os botões de IA avisam que a IA não está configurada. O modelo já foi confirmado; o primeiro uso confirma o cabeçalho da chave.

## Próximas fases
- **2** — planejamento e execução.
- **3** — segundo cérebro.
- **4** — vida e registros pessoais.
- **5** — You Bloom.
- **6** — acervo.
- **7** — IA e automações.
- **8** — portabilidade.
