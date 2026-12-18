# Decisões de arquitetura

Registro das decisões técnicas e de produto, com o motivo de cada uma. Quando a usuária muda uma regra, este arquivo é atualizado **antes** do código.

## Confirmações da usuária (24/11/2026)

| Pendência do prompt | Decisão |
|---|---|
| Horário do preparo do jantar | **20:45–21:30**, `remanejavel_dia` |
| Última refeição do Asta | **22:00** (22:00–22:10), `ancora_fixa`, todos os dias |
| Dobrar roupas | **Segunda-feira**, junto com aspirar e varrer o quarto |
| Provedor de e-mail (Fase 4) | **Adiado**: será decidido no início da Fase 4 |

**Rotina-base:** a Seção 6 do prompt prevalece sobre o perfil geral da usuária (acordar às 07h, sono das 14h às 16h), porque é a informação mais recente e mais específica.

## Stack e ferramentas

1. **Versões fixas.** Next.js 16.4.6, React 19.3, Tailwind 4.3, zod 4.6, Vitest 5.1 e @supabase/ssr 0.12. As versões ficam fixas no `package.json` para builds reproduzíveis.
2. **TypeScript 5.9.3** (`strict` + `noUncheckedIndexedAccess`). A versão "latest" do npm é a 7.x (compilador nativo). Fiquei na 5.9 porque é a linha suportada com segurança pelo `next build`.
3. **Sem ESLint nesta fase.** O Next 16 removeu o `next lint`. A qualidade é garantida por `tsc` strict, testes e build. Dá para adicionar ESLint (flat config) depois, se fizer falta.
4. **Fonte do sistema** (sem Google Fonts). O build não depende de rede externa.
5. **Arquivos gerados automaticamente.**
   - O `create-next-app` não foi usado: a ferramenta foi bloqueada no ambiente. O projeto foi montado à mão com as mesmas convenções.
   - O `shadcn add` gerou imports de um pacote npm chamado `cn`, em vez de `@/lib/utils`. Esse pacote foi removido e os imports foram corrigidos.
   - O `AGENTS.md` é gerado pelo `next dev` e fica versionado, como o próprio Next recomenda.

## Dados e segurança

6. **Tipos de valor como `text` + CHECK** (flexibilidade, tema, status), em vez de `enum` do Postgres. É mais simples acrescentar ou remover valores com uma migration.
7. **FK composta `(id, user_id)`** em todas as relações. O RLS sozinho não impede que uma FK aponte para a linha de outra usuária, porque a checagem de FK ignora o RLS. A FK composta impede.
8. **Funções SQL `SECURITY INVOKER`** (`aplicar_rotina_base`, `atribuir_dia_perfil`, `dividir_bloco`). Elas fazem escritas de várias linhas numa transação, e o RLS continua valendo dentro delas.
9. **Cada dia da semana pertence a um único perfil.** Um trigger em `routine_profiles` garante isso no banco. A troca de perfil de um dia é feita por `atribuir_dia_perfil`, numa operação só.
10. **Rotina-base em TypeScript** (`src/lib/seed/rotina-base.ts`):
    - É a fonte única do seed, validada com zod e testada (sem sobreposições, um perfil por dia, confirmações aplicadas).
    - É gravada no primeiro acesso pela função `aplicar_rotina_base`. A função é idempotente e usa lock por usuária para evitar seed duplicado.
11. **Tipos do banco escritos à mão com zod.** Toda resposta do Supabase é validada em tempo de execução. Não houve `supabase gen types` porque não havia projeto remoto durante o desenvolvimento. Dá para trocar depois.
12. **`prazo_em_risco` é um marcador booleano**, não um status. A tarefa continua `na_fila` e recebe o alerta. Isso atende à regra "permanece na fila com status prazo_em_risco" sem criar um estado que esconda a tarefa da fila.
13. **Tokens OAuth ainda não têm coluna.** Entram na Fase 4, criptografados e acessíveis só pelo servidor. Hoje `integrations.config` guarda apenas configuração sem segredos.

## Configuração e execução

14. **Variáveis do Supabase só no servidor e lidas em execução** (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_ANON_KEY`).
    - Variáveis `NEXT_PUBLIC_*` são congeladas no build, inclusive no servidor. Na prática, um build feito sem elas deixaria o app preso em "configuração pendente".
    - O app ainda não usa cliente Supabase no navegador. Se uma fase futura precisar (ex.: tempo real), adicionamos as variáveis públicas.
15. **Páginas autenticadas são sempre dinâmicas** (`connection()` no contexto da requisição). Isso evita que o build gere uma versão estática.
16. **Autenticação por e-mail e senha** (Supabase Auth). A confirmação de e-mail aceita os dois formatos de link (`token_hash` e `code`). Depois de criar a conta, a recomendação é desativar novos cadastros no painel.
17. **Server Actions** para as mutações, com validação zod e verificação de sobreposição no servidor. A pasta `src/app/api/` fica para rotas que precisam de URL própria (ex.: callbacks OAuth na Fase 4).

## Modelo semanal e interface

18. **Cada perfil tem os próprios blocos.**
    - `routine_blocks.weekdays = null` significa "todos os dias do perfil".
    - O bloco temático da manhã vira 4 blocos, cada um com o seu dia: seg conteúdo, ter artesanato, qua edição e sex artesanato.
    - Blocos com dias fora do perfil ficam "dormentes", sem aparecer, até o dia voltar para o perfil.
19. **Na Fase 1 se edita o modelo semanal.** O calendário Dia/Semana mostra esse modelo nas datas reais.
    - Ao mover um bloco que vale para vários dias, a usuária escolhe entre "todos os dias do perfil" e "só às terças". Na segunda opção, `dividir_bloco` cria uma cópia só para aquele dia da semana.
    - Mudanças pontuais numa data específica entram na Fase 2, via `scheduled_items`.
20. **Sobreposição gera alerta, não bloqueio.**
    - Salvar com sobreposição exige confirmar "Salvar mesmo assim", e o servidor verifica de novo antes de gravar.
    - `referencia_visual` não ocupa tempo, e encostar (fim = início) não conta como sobreposição.
    - Se a rotina já tiver conflitos, eles aparecem na tela Rotinas.
21. **Arrastar e soltar** usa só o mouse (dnd-kit, eixo vertical, encaixe de 5 min).
    - No celular, tocar no bloco abre o formulário, porque o arraste por toque conflita com a rolagem.
    - A duração muda pelo formulário.
    - Clicar num espaço vazio cria um bloco a partir daquele horário.
22. **Quinta-feira:**
    - o exercício fica 08:00–09:00 por padrão, editável ou desativável ("folga");
    - "Janela de preparo" (09:30–10:30) e "Arte-terapia" (10:30–11:30) são âncoras fixas;
    - a partir das 11:30 vale a grade padrão.
23. **Fim de semana leve:**
    - ficam só os essenciais: Asta, remédios, higiene, pausa, refeições e preparo do jantar;
    - páginas matinais existem, mas desativadas: basta ativar o bloco;
    - não há academia, hobby, estudos nem bloco temático.
24. **Energia:**
    - O rótulo do bloco (1–5) é só informativo. O motor da Fase 2 usa a curva de energia das preferências.
    - Curva inicial: 00–06h = 1 · 06–09h = 3 · 09–12h = 4 · 12–15h = 3 · 15–17h = 2 · 17–19:30 = 4 · 19:30–21h = 2 · 21–24h = 1.
    - Mapeamento dos rótulos do prompt: muito baixa = 1, baixa = 2, média = 3, alta = 4, "baixa/média" = 2 (hobby) e "foco estruturado" = 4 (estudos).
25. **Recorrências: estimativas iniciais, editáveis.**
    - Durações: plantas 10 min, lavar 20, secar 15, dobrar 20, aspirar o quarto 20, sala e cozinha 30, banheiro 30, pano no quarto 15, pano na cozinha e sala 20.
    - "Aspirar e varrer o quarto" é **uma única entidade** com dois dias (seg e ter), para manter o histórico unificado.
26. **Navegação só com as áreas prontas** (Hoje, Calendário e Rotinas). As outras entram quando forem funcionais, para não ter tela vazia nem botão sem ação.

## Hospedagem (26/11/2026)

27. **Banco no Supabase.**
    - Uso o projeto que a própria usuária criou ("aplicativo pessoal de rotina adaptativa", região `us-west-2`). As migrations foram aplicadas pela API oficial de gerenciamento.
    - Fica pendente avaliar uma migração para `sa-east-1` (São Paulo), caso a latência incomode no uso real.
28. **App na Vercel.**
    - Projeto "rotina", publicado em <https://rotina-lemon-two.vercel.app>.
    - As funções rodam em `pdx1` (Portland), perto do banco em `us-west-2`, para diminuir o tempo de cada consulta.
    - As variáveis `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SITE_URL` ficam configuradas no projeto da Vercel, nunca no repositório.
    - O deploy é feito pela CLI da Vercel a partir da sessão de desenvolvimento. Ainda não há deploy automático pelo GitHub: o repositório não tem branch base.
29. **Cadastro sem e-mail de confirmação** (`mailer_autoconfirm`). A usuária é a única pessoa que usa o app, e assim o login não depende do envio de e-mails do Supabase. Depois que ela criar a conta, novos cadastros são desativados (`disable_signup`).
30. **Chaves de acesso de gerenciamento** (Supabase Access Token e Vercel Token). Ficam salvas como segredos de rede do ambiente de desenvolvimento e são injetadas pelo proxy: o código e o repositório nunca veem o valor. A usuária pode revogá-las a qualquer momento nos painéis.
31. **Layout no celular.** Grades com conteúdo truncado usam `grid-cols-[minmax(0,1fr)]`. Sem isso, textos longos esticavam a página além da largura da tela (encontrado no teste em celular de 320 e 390 px).

## Fase 2A — decisões (26/11/2026)

32. **Ordem das etapas.** A 2A ("do repositório ao dia") vem antes do motor automático (2B), dos indicadores completos (2C), da IA (3) e das integrações (4).
33. **Princípios de design** (valem para todas as telas):
    - **Previsível e literal:** nada muda na agenda sem aprovação, e cada bloco mostra uma próxima ação concreta.
    - **Pausa depois do almoço intocável:** é âncora fixa e nunca recebe itens.
    - **Fim de bloco visível:** a transição para o próximo bloco aparece com clareza.
    - **Registro não punitivo:** "parcial" conta como avanço, "cancelado" não é falha, e não há sequência que "quebra" em vermelho.
    - **Pouco estímulo visual:** sem notificações agressivas.
    - **Carga ajustada à energia de cada horário.**
34. **Camada por data sobre o modelo semanal.** O modelo (`routine_blocks`) continua sendo a base. O que é de uma data específica fica em `scheduled_items`:
    - **instância do bloco** (`source = 'rotina'`, uma por bloco e data): atividade livre (`focus`), passos (`checklist`, até 4) e execução;
    - **tarefa encaixada** (`source = 'tarefa'`): normalmente dentro de um bloco (`routine_block_id`);
    - **tarefa de casa encaixada** (`source = 'recorrencia'`): dentro de um bloco Casa ou, por edição manual, num horário livre (sem bloco).
    - Editar o modelo continua valendo para todas as semanas. O conteúdo por data não é apagado.
35. **"Vago" × "especificado" é calculado:** um bloco produtivo é "especificado" quando tem atividade livre, pelo menos um passo ou pelo menos uma tarefa encaixada.
36. **Bloco "Casa":** 11:00–11:30, tema `casa`, nos dias do perfil padrão (seg, ter, qua e sex). Decisão da usuária.
    - Quinta, sábado e domingo não têm bloco Casa: a proposta passa as tarefas para o dia útil mais próximo da mesma semana.
    - As plantas só podem andar ±1 dia e respeitam o intervalo mínimo.
    - Os blocos somam 120 min por semana, e a casa pede cerca de 210 min. O que não couber aparece como "sem horário" e pode ser encaixado à mão em qualquer horário livre.
37. **Planejar semana (casa) usa propostas** (`planning_proposals`).
    - O app gera as ocorrências que faltam (sem duplicar, ligadas à mesma atividade) e propõe horários.
    - Nada é gravado na agenda antes da aprovação, que pode ser total ou parcial. A função `aprovar_proposta` grava tudo numa transação.
37b. **Primeira geração da semana corrente.** Só gera ocorrências de hoje em diante. Dias que já passaram antes do planejamento não viram pendência artificial. Pendências e adiamentos reais continuam acumulando.
38. **Intervalo das plantas.** Uma ocorrência só é gerada se estiver a pelo menos `target_interval_days − 1` dias da anterior. Se ficar perto demais, ela é empurrada para a anterior + intervalo, dentro da semana.
39. **Registro de execução** (`registrar_execucao`, numa transação):
    - Cada marcação grava um `execution_record` e atualiza o item.
    - **Tarefas:** concluída → `concluida`; parcial → sessão com os minutos e volta para a fila; adiada ou não iniciada → volta para a fila com `times_postponed + 1`; cancelada → volta para a fila sem contar adiamento.
    - **Ocorrências** recebem o mesmo status.
    - A última marcação é a que vale, e dá para corrigir.
40. **Itens de dias anteriores sem registro.**
    - Tarefas cujos encaixes ficaram todos no passado sem registro voltam para a fila automaticamente, sem contar adiamento.
    - O Hoje mostra esses itens para registro com um toque.
41. **Rastreador único:** hábitos (blocos com `is_habit`; por padrão, páginas matinais e academia) + planejado × feito (atividades, tarefas e casa). Blocos pessoais sensíveis nunca são marcados como hábito por padrão e não entram em indicadores.
42. **Projetos simples** (`projects`: nome, tema e arquivado). Inspirado no jeito como a usuária já organiza tarefas.
43. **Captura rápida:** botão "+" e tecla `N`. Só o título é obrigatório. Uma tarefa sem tema, energia ou duração aparece como "a completar" e não entra nas sugestões automáticas.
44. **Navegação com 6 áreas.** No celular vira uma barra inferior com rótulos curtos.

## Fase 2A.2 — Redesenho (27/11/2026)

45. **Estética "caderno de ateliê"** (escolha da usuária):
    - fundo de papel quente e texto em tinta escura;
    - títulos serifados e corpo sem serifa;
    - linhas finas e separadores pontilhados;
    - sem fundos coloridos nos blocos: a área aparece só como ponto ou fio lateral;
    - tipos de bloco se distinguem pelo traço (âncora em linha cheia, referência em tracejado, remanejável com fio da área).
46. **Rotinas como página de planner:** linha do tempo por perfil, em manhã, tarde e noite. Toque no bloco para editar.
47. **Blocos Casa pela manhã** (escolha da usuária):
    - 07:40–08:00 em todos os dias úteis (perfil padrão e quinta);
    - 09:30–11:00 no fim de semana;
    - o bloco das 11:00–11:30 foi removido;
    - capacidade de cerca de 280 min por semana, contra ~210 min de tarefas de casa.
48. **Áreas como etiquetas editáveis** (Entrega 2). Elas substituem os temas fixos, inclusive nos blocos, para haver um vocabulário só.
49. **Captura em quatro modos** (entrada livre, tarefa, projeto e ideia), com **triagem por perguntas fixas** na Caixa de entrada. A sugestão por IA fica para a Fase 3.
50. **Rituais de planejamento** (Entrega 3): semana em 4 passos, dia com aviso de excesso e encerramento opcional.

## Personal OS — Etapa 1A (29/11/2026)

51. **Evolução para Personal OS.** O app deixa de ser só "rotina adaptativa" e vira um hub que conecta rotina, projetos, tarefas, execução, conteúdo, estudos, vida e (depois) conhecimento. Objetivo de longo prazo: substituir o Notion com algo mais leve e orientado à execução.
52. **Roteiro em etapas** (aprovado pela usuária). Substitui as antigas Fases 2B a 5:
    - **1A — Pronto para segunda (30/11):** performance, aba Execução (Pomodoro 45/15) e importação dos dados reais.
    - **1B — Semana 1, em uso:** navegação de 8 áreas, Dashboard com Painel de Contexto, `Ctrl/Cmd+K` e busca global, 7 perfis de rotina e redesenho visual.
    - **1C — Encaixe automático** de todas as tarefas e recorrências em horários livres, sem invadir o descanso (era a antiga 2B).
    - **1D — Integrações:** IA (captura, imprevistos, perguntas) e Google Calendar. Dependem de chaves e de um projeto no Google Cloud, que a usuária ainda não tem.
    - **Etapa 2:** projetos completos, Criar (editorial e estudos) e Vida (compromissos, casa, Asta, finanças).
    - **Etapa 3:** Conhecimento (segundo cérebro), IA contextual completa e revisões periódicas.
    - **Etapa 4:** inventário de materiais e polimento do PWA.
53. **Regras de performance** (valem para todas as telas daqui em diante):
    - **Resposta imediata:** toda ação muda a tela na hora (estado otimista) e o servidor confirma depois. Se falhar, a tela desfaz e avisa.
    - **"Aguardando" por item**, nunca da lista inteira.
    - **Nenhuma gravação ao abrir uma página** (a única exceção é a manutenção diária da fila, que roda no máximo uma vez por dia, com trava no banco).
    - **No máximo 2 rodadas de consultas** em sequência por página.
    - **Sessão conferida no próprio servidor** (`getClaims()`, com a chave ES256 do projeto). O proxy já valida a sessão a cada navegação.
    - **Rotina-base gravada só quando estiver vazia**, e não em toda requisição.
    - **Tela de carregamento (`loading.tsx`) em toda rota**, para a troca de aba responder na hora.
    - **O "agora" do Hoje é calculado no navegador**: sem recarregar dados a cada minuto.
54. **Execução (Pomodoro).**
    - Padrão 45 min de foco e 15 de pausa, vindos de `user_preferences` (editáveis por sessão).
    - A sessão é gravada em `task_sessions` **ao iniciar** (`ended_at` vazio). Assim ela sobrevive a recarregar a página e a trocar de aparelho. O tempo restante é calculado a partir do horário de início, sem acumular atraso.
    - Interrupções e anotações ficam na própria sessão.
    - Ao encerrar, `registrar_sessao_foco` fecha a sessão e, se a usuária escolher, conclui a tarefa, numa transação.
    - O progresso do projeto é calculado (tarefas concluídas e minutos registrados), não armazenado.
    - Subpassos da tarefa: `tasks.steps`, até 12.
55. **Importação dos dados reais.** A usuária preenche uma planilha no Google Drive, com uma aba por área e gatilhos de memória. Os dados são consolidados, validados com zod e mostrados como prévia antes de gravar. O arquivo com os dados pessoais fica **fora do Git**; só o validador fica versionado.
56. **Navegação de 8 áreas** (1B): cada área só aparece quando tiver função real (mantém a decisão 26). O banco de ideias vira o passo 1 de **Criar**; **Conhecimento** entra na Etapa 3.
57. **Região:** banco e funções continuam nos EUA (`us-west-2` e `pdx1`) até medir o efeito das correções. Mudar para São Paulo exige criar um novo projeto no Supabase e migrar os dados.
58. **Energia 5:** a faixa **08:00–09:30** passa a ter energia 5 (decisão da usuária). Fecha a lacuna aberta na Fase 1.
59. **Segundo cérebro:** módulo próprio, em Markdown, dentro do app (a usuária não usa o Obsidian hoje). Exportação `.md` prevista. Decisão para a Etapa 3.
60. **Direção visual (referências de 29/11/2026, aplicação na 1B):**
    - cantos arredondados, blocos por categoria e painel de navegação lateral;
    - ilustrações e elementos fofos (sem aparência de imagem gerada por IA);
    - gráficos leves;
    - a paleta **não** vem das referências e ainda será definida.

## Personal OS — Prompt mestre (04/12/2026)

61. **Novo roteiro (prompt mestre).** Substitui as etapas 1B, 1C, 1D e 2 a 4 da decisão 52. Cada fase termina com relatório e aprovação:
    - **0** auditoria (feita em 04/12);
    - **1** estrutura e visual: protótipo, cores e navegação lateral, Visão geral, busca `Ctrl/Cmd+K`, captura universal com anexos, ligações e nota simples;
    - **2** planejamento (refeito do zero, testado antes de substituir o atual) e execução;
    - **3** segundo cérebro;
    - **4** vida e registros pessoais (inclui humor);
    - **5** You Bloom (pautas, calendário editorial, laboratório de feed, referências);
    - **6** acervo de materiais;
    - **7** IA e automações (Claude, Gemini, Google Calendar e Drive);
    - **8** portabilidade (PWA, backups, exportação).
62. **Privacidade simplificada** (pedido da usuária: "não precisa ser tão obcecado"). Substitui a regra de neutralidade da seção 4 do `CLAUDE.md`. Registro de humor e outros registros pessoais são normais no app, sem fluxo de consentimento a cada uso. O que continua valendo: cada conta só vê os próprios dados, as chaves ficam no servidor e o app não diagnostica.
63. **You Bloom: o Personal OS é a fonte da verdade** de pautas, calendário editorial e tarefas de produção. Os geradores de carrossel (Python) e de Reels (Remotion) continuam no computador da usuária e são citados pelo número do catálogo.
64. **Notas no banco, em Markdown, com exportação `.md`** (padrão adotado; a usuária não respondeu a este item e pode mudar).
65. **A planilha de levantamento sai de cena** (revoga a decisão 55). Os dados reais entram pela captura direta na Caixa de entrada e são organizados depois.
66. **Direção visual revista** (substitui as decisões 45 e 60). A usuária recusou o visual baseado no kit da marca You Bloom e pediu algo mais próximo das referências de 29/11:
    - cartões grandes e arredondados com fundo colorido e formas decorativas grandes e suaves;
    - barra lateral escura com ícones;
    - saudação no topo, busca, minicalendário e linha do tempo do dia;
    - gráficos leves e histórico de humor com rostinhos;
    - ilustrações e ícones fofos, sem aparência de imagem gerada por IA;
    - **paleta do prompt mestre** como ponto de partida. Texto só em oliva profundo (ou creme sobre fundo escuro); as cores claras servem de fundo, porque têm contraste baixo para texto;
    - o kit da marca (Caligrafia, costura, selo) fica restrito ao núcleo You Bloom.
67. **Velocidade de entrega:** a usuária quer o app pronto e funcional o quanto antes. O protótipo é rápido e serve só para validar a direção. Depois disso, cada entrega pequena é publicada assim que passar nos testes.
68. **Modelo de dados do Personal OS:**
    - poucas entidades: tarefa, projeto, nota, pauta, material, registro pessoal e anexo;
    - uma **tabela de ligações genérica**, de qualquer registro para qualquer registro;
    - as ideias viram notas do tipo "ideia", com migração dos dados;
    - anexos no Supabase Storage, em balde privado;
    - busca de texto do Postgres, em português e sem acento.
69. **Arquivos locais:** o app é a fonte da verdade. Importação por upload, exportação em zip `.md` e leitura do acervo do Drive na Fase 7. A File System Access API não é usada como base: só funciona no Chrome e no Edge e pede permissão a cada sessão.

70. **Rotina real (04/12/2026, confirmada pela usuária):** o único compromisso fixo hoje é o **trabalho, das 08:00 às 14:00, de segunda a sábado**. Academia, estudos e os demais blocos da rotina-base não acontecem em horário fixo. A usuária aprovou trocar os blocos "por outra configuração":
    - **âncoras** são só o trabalho e os **compromissos** com data e hora (guardados na agenda por data, `scheduled_items` com origem `compromisso`); o resto do dia é tempo livre, sem blocos;
    - a **capacidade do dia** é quanto desse tempo livre ela quer usar: folga, leve, normal ou cheio (minutos de cada nível editáveis em Rotinas). Não é o total de horas livres;
    - o **plano do dia** é uma lista curta tirada da fila (`tasks.planned_for`), com horário opcional. O que passou da data sem ser feito vai para **"decidir"** (hoje, amanhã, fila, feito ou cancelar), sem voltar sozinho;
    - **hábitos** viram metas da semana (ex.: academia 3×), sem horário, marcados por dia;
    - **casa e plantas** aparecem no Hoje quando vencem (pelos dias da semana de cada atividade). Uma pendência atrasada aparece uma vez só, sem acumular;
    - os blocos antigos foram **desativados**, não apagados: os três perfis antigos ficaram sem dias e um perfil novo, "Semana flexível", cobre os 7 dias. Voltar atrás é reatribuir os dias e reativar os blocos.
71. **Visual aplicado ao app (entrega 1.2):** paleta do prompt mestre e fonte Figtree; barra lateral escura agrupada por núcleo no computador e barra inferior com captura no centro no celular. A busca entra na 1.4: não aparece botão de busca antes de ela funcionar.

72. **Ordem de entrega após a Fase 1.2** (combinada com a usuária em 04/12): (1) rotina por capacidade e Hoje novo; (2) planejamento da semana por capacidade, que substitui o ritual de 4 passos (ele dependia dos blocos desativados); (3) captura universal e notas; (4) Visão geral, registro de humor e busca `Ctrl/Cmd+K`.
73. **Hábitos iniciais** (ajustáveis em Rotinas): "Páginas matinais" 5× por semana (no app, o bloco de fim de semana estava desligado) e "Academia / exercício" 3× por semana. O 3× é **hipótese de partida**: a usuária disse que a academia não tem horário fixo, mas não disse a frequência.
74. **A rotina-base continua no cadastro de contas novas** (só existe a conta da usuária e os cadastros estão fechados). Ela serve aos testes de banco. Se um dia abrir cadastro, o padrão passa a ser a configuração flexível.
75. **Notas e captura (entrega 1.5, aplica as decisões 64 e 68):**
    - tabela `notes` com quatro tipos: nota, ideia, link (com endereço) e pensamento. O corpo é Markdown, editado com salvamento automático e exportado como `.md`;
    - as **ideias viraram notas do tipo "ideia"** (dados copiados na migração). A aba "Ideias" de Tarefas leva para `/notas?tipo=ideia`. A tabela `ideas` fica só como histórico, sem uso no app;
    - **ligações** (`links`) entre nota, tarefa e projeto valem nos dois sentidos. O par é gravado numa ordem fixa, então não há ligação duplicada invertida. Ligações somem junto com o registro apagado (gatilho) e só ligam registros da própria conta;
    - "virar tarefa" e "virar projeto" a partir de uma nota criam o registro e já deixam ligado à nota, que continua guardada;
    - a triagem ganhou **"manter como nota"** e **"arquivar"**. Arquivados ficam visíveis no fim da Caixa de entrada e podem voltar para a triagem;
    - a captura rápida ganhou o modo **Nota** (com tipo escolhível; se o texto for um endereço web, vira link). A entrada livre continua indo para a Caixa de entrada;
    - anexos (foto e arquivo) ficam para depois, com o Storage.
76. **Visão geral, humor e busca (entregas 1.3 e 1.4, desenho do protótipo aprovado):**
    - a **Visão geral** (`/visao-geral`) vira a tela inicial: o endereço raiz e a entrada levam para ela. O Hoje continua sendo a tela de operar o dia. No celular, a barra inferior fica como no protótipo: Início, Hoje, captura, Notas e Mais;
    - todos os cartões usam dados reais:
      - **Agora**: o que está acontecendo e o que vem depois;
      - **Foco da semana**: minutos, sessões e interrupções das sessões de foco;
      - **Pede a sua atenção**: o que está em "decidir", prazos em até 3 dias, lembretes de hoje e casa atrasada;
      - **Como está o dia?**: o registro de humor;
      - **Em andamento**: projetos ativos com o progresso dos passos;
      - **Tarefas de hoje**: o plano do dia, com marcar feito;
      - **Capturas recentes**: últimas notas e itens da caixa;
      - **minicalendário**: dias com compromisso ou tarefa planejada;
      - **Linha do dia**: capacidade, âncoras e tarefas com horário;
    - **humor**: tabela `mood_logs` com um registro por dia e cinco rostinhos (pesado, cansativo, ok, bom, ótimo), mais uma nota opcional. Escolher de novo troca o do dia. O app não diagnostica nem apresenta correlação como causa (decisão 62). Vários registros no mesmo dia ficam para a Fase 4, se ela quiser;
    - **busca `Ctrl/Cmd+K`** no Postgres, sem acento (`unaccent`):
      - prefixo pela configuração `simple`, para achar enquanto digita;
      - radical pela configuração `portuguese`, para singular e plural;
      - coluna gerada `busca` em notas, tarefas, projetos e lembretes;
      - a função `buscar` respeita o RLS (cada conta só acha o que é seu);
      - a janela também lista telas e ações rápidas. O botão de busca aparece no topo (decisão 71: só agora, porque funciona).

77. **Bloco livre no Foco** (04/12/2026, pedido da usuária). Para saídas e afazeres juntos (ex.: devolver produto e ir ao mercado no mesmo caminho), que não cabem num Pomodoro:
    - na Execução, o modo **Bloco livre** deixa escolher várias tarefas (até 10) e começa um **cronômetro que conta para cima**, sem hora para acabar;
    - durante o bloco, cada tarefa é marcada quando termina; aparece um aviso discreto do próximo compromisso ou trabalho do dia (sem alarme);
    - **Voltei** encerra: as marcadas ficam concluídas e as outras continuam na fila como estavam;
    - tabela `free_blocks` (no máximo um bloco aberto, e nunca junto com uma sessão de foco). Ao encerrar, o tempo é dividido em partes iguais entre as tarefas, como sessões do tipo `livre` em `task_sessions`, para o tempo de cada tarefa ficar registrado;
    - **não conta como foco**: o cartão Foco da semana e o total de foco do dia ignoram sessões `livre`. O bloco aparece no histórico do dia, separado;
    - limite de 12 horas por bloco, para um bloco esquecido aberto não virar um dia inteiro;
    - fora por enquanto (decisão da usuária): agrupar tarefas no planejamento e um "volto por volta de".

78. **Prioridades depois do uso (07/12/2026, respostas da usuária):**
    - ordem dos pacotes: 1 (ajustes) → 2 (agenda mensal e planejar na agenda) → 4 (roteiro) → 3 (roda da vida) → 5 (IA). **Essenciais** para ela: ditado por voz, agenda, horário para casa e hábitos e a área Cuidados;
    - o Pacote 1 vira duas entregas. **1a**: horário em casa, cuidados e hábitos, e ditado por voz. **1b**: histórico de humor, cores (paleta maior, cor personalizada e cor de projeto) e atalho "Mover para projeto";
    - **Cuidados**: atividades recorrentes com tema `pessoal` (banho, dentes, skincare), configuradas como a Casa. O cartão do Hoje vira "Casa e cuidados". As duas atividades sem tema que ela já tinha criado (dentes e banho) passam para Cuidados;
    - **horário**: casa e cuidados têm um horário padrão opcional (`preferred_time`) e, no dia, um horário só daquele dia (`recurring_occurrences.planned_time`), que vale mais. Hábitos ganham horário padrão opcional. No celular, o horário é escolhido tocando, não arrastando. O que tem horário entra na Linha do dia e no "Depois" da Visão geral;
    - **ditado por voz**: reconhecimento de fala do próprio navegador (Web Speech API, `pt-BR`), sem IA e sem custo. Ele aparece na captura e nas notas só onde o navegador oferece o recurso. O suporte no iPhone precisa ser testado no aparelho;
    - **roda da vida** (Pacote 3) usa as áreas que ela de fato usa: criatividade, casa e cuidado, relacionamentos, trabalho, saúde, finanças e estudos;
    - **IA**: ver a resposta sobre "IA pessoal" no PROGRESS. A decisão fica para o Pacote 5.

79. **Ajustes de 07/12 (respostas da usuária):**
    - o **Pacote 4 (Roteiro) saiu da fila**: ela considerou dispensável. O bloco livre (decisão 77) já cobre a saída com várias tarefas;
    - **IA (Pacote 5)**: ela aceita usar o Gemini ou um modelo no computador. Um modelo que não roda no celular não serve. A assinatura Gemini Pro é do app do Gemini; a API é cobrada à parte (tem cota grátis no AI Studio). Isso precisa ser conferido nos termos atuais quando chegarmos lá;
    - **1b** segue como planejado:
      - histórico de humor em `/humor`: mês em rostinhos e notas por dia;
      - cores: paleta maior, cor personalizada (`#rrggbb`) nas áreas e cor também nos projetos (opcional; sem cor, o projeto usa a da área);
      - atalho "Mover para projeto" na lista de tarefas.

80. **Pacote 2, Agenda (08/12, aprovado pela usuária):**
    - o Calendário ganha a visão **Mês**, ao lado de Dia e Semana. Cada dia mostra o nível de capacidade, os compromissos, as tarefas planejadas e os lembretes. No celular, cada dia mostra pontinhos e o detalhe abre ao tocar;
    - **planejar direto na agenda**: tocar num dia (no mês, ou na faixa de dias das visões Dia e Semana) abre o painel do dia. Lá dá para trocar o nível, criar tarefa no dia, puxar tarefa da fila, tirar tarefa do dia, concluir, criar e excluir compromisso e marcar lembrete. Usa as mesmas ações do Hoje e do Planejar (nada de tabela nova);
    - **navegar além da semana**: setas, "Hoje" e "Ir para data" nas três visões;
    - arrastar e soltar no mês fica para depois (frágil no celular).

81. **Pacote 3, Roda da vida (08/12, respostas da usuária):**
    - **as áreas da roda são as mesmas áreas das tarefas**, para cruzar nota com tempo e tarefas. As áreas viram 8: Criatividade, Casa e cuidado, Relacionamentos, Trabalho/sustento, Finanças, Projetos, Estudos e Saúde;
    - **subáreas**: uma área pode ter uma área-mãe (um nível só). You Bloom e Criação de conteúdo viram subáreas de Projetos. Tempo e tarefas de uma subárea somam na mãe; a roda mostra só as áreas de primeiro nível;
    - **mescla** das áreas atuais: Artesanato/hobby e Hobby → Criatividade; Casa → Casa e cuidado; Trabalho → Trabalho/sustento; Saúde mental e Saúde física → Saúde; Relacionamentos e Estudos ficam; Finanças e Projetos são novas. A área de origem é arquivada, não apagada. A tela de Áreas ganha "Mesclar em…" para fazer isso de novo no futuro;
    - "Fora das estatísticas" (já existia) também tira a área da roda;
    - **escala de 1 a 10** nas duas avaliações;
    - **Planejar** vira três abas: **Dia**, **Semana** e **Mês**:
      - Dia: o painel do dia da agenda (decisão 80) numa página, com troca de data;
      - Semana: ganha no topo "Como foi a semana passada" (nota de 1 a 10 por área, comentário, tempo e tarefas da área);
      - Mês: avaliação do mês passado, foco do mês (até 3 áreas ou projetos e uma anotação) e comparação mês a mês;
    - **tempo por área** = minutos de foco e de bloco livre (área da tarefa, ou do projeto) + casa e cuidados concluídos (duração da atividade). Também conta tarefas concluídas e hábitos marcados. Tarefa sem área aparece como "Sem área" (são as antigas, do mercado);
    - página **Roda da vida** no menu Vida, com histórico de notas e tempo. Só mostra e registra; não diagnostica.

82. **Pacote 5, IA (08/12, aprovado pela usuária):**
    - **provedor: API do Gemini** (Google AI Studio), atrás de uma interface própria (`src/lib/ai/`), para dar para trocar depois. A chave fica só no servidor (`GEMINI_API_KEY`, nas variáveis do Vercel); o modelo é configurável (`GEMINI_MODEL`);
    - **termos verificados em 08/12** (página de preços do Gemini): o nível gratuito **usa o conteúdo enviado para melhorar os produtos do Google**; o pago não. A cota gratuita é por projeto, muda sem aviso e zera à meia-noite do Pacífico. A usuária decide entre gratuito e pago;
    - **o que vai para a IA**: só o que a ação precisa. Para completar uma tarefa: título, notas da tarefa e os nomes das áreas e projetos. Para organizar a captura: o texto ditado ou escrito, a data de hoje e os nomes das áreas e projetos. Humor, diário, notas e avaliações **não** são enviados;
    - **completar tarefa**: botão "Completar com IA" no formulário. A sugestão (área, projeto, duração, prioridade, energia e prazo, se o texto falar) só preenche o formulário; nada é salvo sem a usuária apertar Salvar;
    - **organizar captura**: botão "Organizar com IA" na captura. A IA separa o texto em tarefas, compromissos, lembretes, compras e notas, e escreve uma pergunta para cada dado que faltar (ex.: "Que horas é o dentista?"). A usuária responde no próprio campo (digitando ou ditando), ajusta, desmarca o que não quiser e salva. Sem segunda chamada à IA;
    - toda resposta da IA passa por validação (`zod`); ids de área e projeto que não existem são descartados;
    - **teste real (08/12, com a chave da usuária, pelo endpoint compatível com OpenAI):**
      - o modelo `gemini-3.5-flash-lite` existe e respondeu nos dois recursos;
      - o schema da captura com limites de tamanho foi recusado ("too many states"). Por isso os limites ficam só no zod e o schema enviado leva apenas tipos, campos e listas de opções;
      - sem schema, o modelo às vezes devolve uma lista solta, que agora é aceita;
      - o Google respondeu 503 ("alta demanda") com frequência, e uma chamada levou 139 s. Então: uma nova tentativa automática no 503/500, limite de 25 s, e as mensagens "sobrecarregada, tente de novo em um minuto ou preencha à mão";
      - o cabeçalho `x-goog-api-key` do endpoint nativo (o que o app usa) é o documentado, mas não deu para testar daqui. O primeiro uso em produção confirma; se falhar, o app mostra "chave recusada".

83. **Projetos de trabalho: etapas, situação, dependências e importação (16/12, aprovado pela usuária):**
    - quatro fases, com aprovação ao fim de cada uma e **antes de qualquer migração em produção**:
      - Fase 1: etapas (R1), situação (R2) e campos de planejamento (R4);
      - Fase 2: dependências entre tarefas (R3);
      - Fase 3: importação por JSON (R5);
      - Fase 4: casa e cuidados entram no dia, com capacidade, horário e uma linha do dia cronológica;
    - **ambiente de teste (opção A)**: Postgres local e prévia local; só depois, com o ok dela, a migração vai para produção. Há um só projeto Supabase, e os previews da Vercel usam o banco de produção. As migrações só acrescentam, então o app publicado continua funcionando com o banco novo;
    - migrações **só aditivas**: nada é renomeado ou removido. Cada uma tem um script de desfazer em `supabase/rollback/`;
    - **etapas**: tabela nova `task_steps` (título, duração opcional, feita, ordem), um nível só. Os "Subpassos" do Foco passam a usar essa tabela. A coluna antiga `tasks.steps` fica, sem uso (estava vazia em produção). A soma das durações das etapas aparece só como referência; a duração da tarefa continua sendo o tempo ativo. Concluir a última etapa só **sugere** concluir a tarefa;
    - **situação** (`follow_up_status`), separada dos estados de planejamento (`status`): não iniciada, em andamento, aguardando, bloqueada ou concluída:
      - aguardando pede quem e desde quando, com "cobrar em" opcional. A partir dessa data, o Hoje mostra "Cobrar …";
      - bloqueada pede o motivo (na Fase 2, também a tarefa que bloqueia);
      - a coerência entre concluída (`status`) e situação concluída fica **num gatilho do banco**, porque a conclusão acontece em quatro lugares (app, sessão de foco, bloco livre e resultado de bloco). Desmarcar a conclusão volta a situação para não iniciada;
      - marcar uma etapa como feita numa tarefa não iniciada a deixa em andamento;
      - "Puxar da fila" e a capacidade do dia ignoram tarefas aguardando ou bloqueadas;
    - **campos de planejamento**, todos opcionais e na seção recolhível "Mais detalhes": próxima ação (aparece abaixo do título), critério de conclusão, espera estimada em dias e início sugerido;
    - **Encaixadas** (`status = agendada`) é sobra do modelo antigo de blocos e não muda.
    - **Fase 2, dependências (18/12, ok da usuária para seguir):**
      - tabela nova `task_dependencies` (tarefa → tarefa da qual depende), várias por tarefa, entre projetos diferentes, com a mesma regra de acesso por conta. A coluna antiga `tasks.depends_on` (vazia em produção) é copiada para a tabela e fica sem uso;
      - o banco recusa ciclos (A depende de B que depende de A, em qualquer profundidade) e a tarefa depender dela mesma. O app mostra "Isso criaria um ciclo";
      - "bloqueada por dependência" é **calculado**, não gravado: a tarefa tem alguma dependência que não está concluída nem cancelada. Ela aparece com "Depende de: …" e, como aguardando e bloqueada, fica fora de "Puxar da fila" e da capacidade do dia. A situação escolhida à mão não muda;
      - dependência cancelada conta como resolvida;
      - **"Liberada"**: quando a última dependência pendente é concluída (ou cancelada), um gatilho grava `tasks.released_at`. O aviso aparece por 3 dias ou até ela abrir a tarefa (editar ou Foco), o que vier primeiro. Se a dependência for reaberta, o aviso some;
      - situação "bloqueada" passa a aceitar dependência no lugar do motivo: pede motivo **ou** ao menos uma dependência.
    - **Fase 3, importação por JSON (18/12, ok da usuária para seguir):**
      - tela "Importar" (botão em Tarefas, rota `/tarefas/importar`): colar o JSON ou escolher um arquivo `.json`, no formato combinado (`projetos` e `tarefas`, campos em português);
      - coluna nova `import_key` (a `chave` do JSON) em projetos e tarefas, única por conta. Chave que já existe → atualiza; chave nova → cria. Importar o mesmo JSON duas vezes dá "0 criadas";
      - **prévia antes de gravar**: "vai criar X, atualizar Y, sem mudança Z", com os erros (área, projeto ou dependência que não existe, ciclo, valor fora do permitido). Com erro, nada é gravado; ela corrige o JSON e tenta de novo;
      - projeto sem chave com o **mesmo nome** de um projeto do JSON é vinculado a ele (o nome já é único por conta). Tarefa sem chave com o **título exato** aparece na prévia com uma caixa "vincular a esta chave", marcada item a item; desmarcada, a importação cria uma tarefa nova;
      - **nunca apaga**: campos ausentes no JSON não mudam; etapas e dependências só são acrescentadas (etapa com o mesmo título tem a duração atualizada; nenhuma é removida nem desmarcada); a importação não reabre tarefa concluída no app;
      - **nada entra no plano nem na agenda**: tarefa nova entra na fila; a importação não toca em `planned_for`, horário nem agenda;
      - a prévia é recalculada no servidor na hora de gravar (não confia no navegador). A gravação é feita em passos e é idempotente: se algo falhar no meio, importar de novo completa sem duplicar;
      - `aguardando` aceita `null`, um texto (quem) ou `{"quem", "desde", "cobrar_em"}`; `area` e `status` do projeto são comparados pelo nome, sem diferenciar maiúsculas.

## Lacunas abertas

- ~~Tarefas domésticas sem bloco de tema `casa`~~: resolvido na decisão 36.
- ~~Energia 5 sem horário~~: resolvido na decisão 58.
- ~~"Humor" nas referências visuais~~: é registro de humor (referência 3 e prompt mestre). Resolvido na decisão 62.
- ~~Acesso de gerenciamento ao Supabase~~: token renovado pela usuária em 04/12.
