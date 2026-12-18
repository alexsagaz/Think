import { describe, expect, it } from "vitest";
import { parseImportText, planImport, type ExistingState, type ExistingTask } from "./plan";

const AREA = { id: "a1", name: "Trabalho/sustento" };
const today = "2026-12-18";
const none = new Set<string>();

const sample = {
  projetos: [{ chave: "SONIC-A", nome: "Escala 5x2 e jornada", area: "trabalho/sustento", status: "Ativo", objetivo: "Nova escala" }],
  tarefas: [
    { chave: "SONIC-A1", projeto: "SONIC-A", titulo: "Levantar as folgas", duracao_min: 30 },
    {
      chave: "SONIC-A2",
      projeto: "SONIC-A",
      titulo: "Montar a escala",
      prioridade: 1,
      energia: null,
      duracao_min: 105,
      espera_dias: 1,
      inicio_sugerido: "2026-12-16",
      prazo: "2026-12-16",
      divisivel: true,
      situacao: "nao_iniciada",
      aguardando: null,
      proxima_acao: "Listar quem folga",
      depende_de: ["SONIC-A1"],
      etapas: [{ titulo: "Rascunho", duracao_min: 30 }, { titulo: "Revisar" }],
    },
  ],
};

const parse = (o: unknown) => {
  const r = parseImportText(JSON.stringify(o));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.data;
};

const emptyState: ExistingState = { areas: [AREA], projects: [], tasks: [] };

/** Simula o banco depois de gravar a prévia: o que foi criado passa a existir com a chave. */
function afterApply(state: ExistingState, file = parse(sample)): ExistingState {
  const plan = planImport(file, state, { links: none, today });
  const projects = [...state.projects];
  for (const p of plan.projects) {
    if (p.action === "criar") projects.push({ id: `p-${p.key}`, name: p.name, key: p.key, areaId: (p.row.area_id as string) ?? null, status: (p.row.status as "ativo") ?? "ativo", goal: (p.row.goal as string) ?? null, notes: null });
  }
  const tasks: ExistingTask[] = [...state.tasks];
  for (const t of plan.tasks) {
    if (t.action !== "criar") continue;
    const r = t.row;
    tasks.push({
      id: `t-${t.key}`,
      title: t.title,
      key: t.key,
      status: "na_fila",
      projectId: t.project && "key" in t.project ? `p-${t.project.key}` : null,
      areaId: (r.area_id as string) ?? null,
      priority: (r.priority as number) ?? 3,
      energyLevel: (r.energy_level as number) ?? null,
      estimatedMin: (r.estimated_min as number) ?? null,
      waitDays: (r.wait_days as number) ?? null,
      startOn: (r.start_on as string) ?? null,
      deadlineAt: r.deadline ? `${r.deadline as string}T23:59:00-03:00` : null,
      divisibility: (r.divisibility as "divisivel") ?? "nao_divisivel",
      followUpStatus: (r.follow_up_status as "nao_iniciada") ?? "nao_iniciada",
      waitingFor: (r.waiting_for as string) ?? null,
      waitingSince: (r.waiting_since as string) ?? null,
      followUpOn: (r.follow_up_on as string) ?? null,
      blockedReason: null,
      nextAction: (r.next_action as string) ?? null,
      doneCriteria: (r.done_criteria as string) ?? null,
      notes: (r.notes as string) ?? null,
      steps: t.stepsToAdd.map((s, i) => ({ id: `s-${t.key}-${i}`, title: s.title, estimatedMin: s.estimatedMin })),
      dependsOn: [],
    });
  }
  for (const t of plan.tasks) {
    const self = tasks.find((x) => x.key === t.key)!;
    self.dependsOn = t.depsToAdd.map((d) => ("id" in d ? d.id : `t-${d.key}`));
  }
  return { areas: state.areas, projects, tasks };
}

describe("importação por JSON (Fase 3)", () => {
  it("primeira vez cria tudo; a área é achada sem diferenciar maiúsculas; tarefa herda a área do projeto", () => {
    const plan = planImport(parse(sample), emptyState, { links: none, today });
    expect(plan.errors).toEqual([]);
    expect(plan.counts).toEqual({ criar: 3, atualizar: 0, sem_mudanca: 0 });
    expect(plan.projects[0]!.row).toMatchObject({ area_id: "a1", status: "ativo", import_key: "SONIC-A" });
    expect(plan.tasks[0]!.row.area_id).toBe("a1");
    expect(plan.tasks[1]!.depsToAdd).toEqual([{ key: "SONIC-A1" }]);
    expect(plan.tasks[1]!.stepsToAdd).toHaveLength(2);
    // Nada de plano do dia.
    for (const t of plan.tasks) expect(Object.keys(t.row).some((k) => k.startsWith("planned"))).toBe(false);
  });

  it("importar o mesmo arquivo de novo: 0 criadas, tudo sem mudança", () => {
    const state = afterApply(emptyState);
    const plan = planImport(parse(sample), state, { links: none, today });
    expect(plan.errors).toEqual([]);
    expect(plan.counts).toEqual({ criar: 0, atualizar: 0, sem_mudanca: 3 });
  });

  it("muda só o que veio diferente; campo ausente não mexe; etapa nova só acrescenta", () => {
    const state = afterApply(emptyState);
    const changed = structuredClone(sample);
    changed.tarefas[1]!.duracao_min = 90;
    changed.tarefas[1]!.etapas = [{ titulo: "Rascunho", duracao_min: 45 }, { titulo: "Enviar" }];
    delete (changed.tarefas[1] as Record<string, unknown>).proxima_acao;
    const plan = planImport(parse(changed), state, { links: none, today });
    const op = plan.tasks[1]!;
    expect(op.action).toBe("atualizar");
    expect(op.row).toEqual({ estimated_min: 90 });
    expect(op.stepsToAdd).toEqual([{ title: "Enviar", estimatedMin: null }]);
    expect(op.stepsToUpdate).toHaveLength(1);
    expect(plan.counts).toEqual({ criar: 0, atualizar: 1, sem_mudanca: 2 });
  });

  it("erros: área, projeto e dependência inexistentes, chave repetida, ciclo", () => {
    const bad = {
      tarefas: [
        { chave: "X1", titulo: "a", area: "Lazer", projeto: "NAO", depende_de: ["X2", "FANTASMA"] },
        { chave: "X2", titulo: "b", depende_de: ["X1"] },
        { chave: "X2", titulo: "c" },
      ],
    };
    const msgs = planImport(parse(bad), emptyState, { links: none, today }).errors.map((e) => `${e.where}: ${e.message}`);
    expect(msgs.some((m) => m.includes('Área "Lazer"'))).toBe(true);
    expect(msgs.some((m) => m.includes('Projeto "NAO"'))).toBe(true);
    expect(msgs.some((m) => m.includes('"FANTASMA"'))).toBe(true);
    expect(msgs.some((m) => m.includes("Chave repetida"))).toBe(true);
    expect(msgs.some((m) => m.startsWith("dependências: Ciclo"))).toBe(true);
  });

  it("ciclo com uma dependência que já existe no app", () => {
    const state = afterApply(emptyState);
    const plan = planImport(parse({ tarefas: [{ chave: "SONIC-A1", titulo: "Levantar as folgas", depende_de: ["SONIC-A2"] }] }), state, { links: none, today });
    expect(plan.errors.map((e) => e.message).join()).toContain("Ciclo");
  });

  it("tarefa sem chave com o mesmo título: sugere vincular; só vincula se ela marcar", () => {
    const old: ExistingTask = { ...afterApply(emptyState).tasks[0]!, id: "velha", key: null, title: "Levantar as folgas", projectId: null };
    const state: ExistingState = { areas: [AREA], projects: [], tasks: [old] };
    const file = parse({ tarefas: [{ chave: "SONIC-A1", titulo: "Levantar as folgas", duracao_min: 30 }] });
    const semVinculo = planImport(file, state, { links: none, today });
    expect(semVinculo.tasks[0]!.action).toBe("criar");
    expect(semVinculo.tasks[0]!.linkCandidate).toEqual({ id: "velha", title: "Levantar as folgas" });
    const comVinculo = planImport(file, state, { links: new Set(["SONIC-A1"]), today });
    expect(comVinculo.tasks[0]!.action).toBe("atualizar");
    expect(comVinculo.tasks[0]!.id).toBe("velha");
    expect(comVinculo.tasks[0]!.linked).toBe(true);
  });

  it("projeto sem chave com o mesmo nome recebe a chave", () => {
    const state: ExistingState = { areas: [AREA], projects: [{ id: "p1", name: "Escala 5x2 e jornada", key: null, areaId: "a1", status: "ativo", goal: "Nova escala", notes: null }], tasks: [] };
    const plan = planImport(parse(sample), state, { links: none, today });
    expect(plan.projects[0]).toMatchObject({ action: "atualizar", id: "p1", row: { import_key: "SONIC-A" } });
    expect(plan.tasks[0]!.project).toEqual({ id: "p1" });
  });

  it("não reabre tarefa concluída no app", () => {
    const state = afterApply(emptyState);
    state.tasks[0]!.status = "concluida";
    state.tasks[0]!.followUpStatus = "concluida";
    const file = parse({ tarefas: [{ chave: "SONIC-A1", titulo: "Levantar as folgas", situacao: "em_andamento" }] });
    const op = planImport(file, state, { links: none, today }).tasks[0]!;
    expect(op.action).toBe("sem_mudanca");
    expect(op.notes[0]).toContain("concluída");
  });

  it("aguardando aceita texto ou objeto e exige quem", () => {
    const ok = parse({ tarefas: [
      { chave: "W1", titulo: "a", situacao: "aguardando", aguardando: "a contadora" },
      { chave: "W2", titulo: "b", situacao: "aguardando", aguardando: { quem: "o síndico", cobrar_em: "2026-12-20" } },
      { chave: "W3", titulo: "c", situacao: "aguardando" },
    ] });
    const plan = planImport(ok, emptyState, { links: none, today });
    expect(plan.tasks[0]!.row).toMatchObject({ waiting_for: "a contadora", waiting_since: today, follow_up_on: null });
    expect(plan.tasks[1]!.row).toMatchObject({ waiting_for: "o síndico", follow_up_on: "2026-12-20" });
    expect(plan.errors.map((e) => e.where)).toEqual(["tarefa W3"]);
  });

  it("JSON inválido e campo fora do formato dão erro legível", () => {
    const broken = parseImportText("{ tarefas: [");
    expect(broken.ok).toBe(false);
    const wrong = parseImportText(JSON.stringify({ tarefas: [{ chave: "Z1", titulo: "a", prioridade: 9 }] }));
    expect(wrong.ok ? [] : wrong.errors).toEqual([{ where: "tarefa Z1 (prioridade)", message: "Prioridade de 1 a 5." }]);
  });
});
