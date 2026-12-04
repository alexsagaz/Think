import { describe, expect, it } from "vitest";
import { attentionItems, dayLine, focusWeek, monthGrid, monthRange, projectProgress, shiftMonth } from "./overview";

describe("pede a sua atenção", () => {
  const base = { today: "2026-12-04", overdueCount: 0, deadlines: [], reminders: [], houseOverdue: [], inboxCount: 0 };

  it("prazos em até 3 dias, do mais urgente; prazo de hoje ou vencido é urgente", () => {
    const r = attentionItems({
      ...base,
      deadlines: [
        { id: "a", title: "Orçamento", deadline: "2026-12-06" },
        { id: "b", title: "Entrega", deadline: "2026-12-04" },
        { id: "c", title: "Longe", deadline: "2026-12-20" },
        { id: "d", title: "Atrasada", deadline: "2026-12-01" },
      ],
    });
    expect(r.map((i) => [i.text, i.tag, i.tone])).toEqual([
      ["Atrasada", "prazo passou", "urgente"],
      ["Entrega", "prazo hoje", "urgente"],
      ["Orçamento", "prazo em 2 dias", "normal"],
    ]);
  });

  it("decidir, casa e caixa de entrada com texto no singular e no plural", () => {
    const r = attentionItems({ ...base, overdueCount: 1, houseOverdue: [{ title: "Louça" }, { title: "Plantas" }, { title: "Roupa" }], inboxCount: 3 });
    expect(r.map((i) => i.text)).toEqual(["1 tarefa ficou de dias anteriores", "Louça, Plantas e mais 1", "3 itens na Caixa de entrada"]);
  });

  it("nada pedindo atenção devolve lista vazia; o máximo é respeitado", () => {
    expect(attentionItems(base)).toEqual([]);
    expect(attentionItems({ ...base, inboxCount: 1, overdueCount: 2 }, 1)).toHaveLength(1);
  });
});

describe("foco da semana", () => {
  it("soma por dia no fuso de São Paulo e ignora o que está fora da semana", () => {
    const week = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
    const r = focusWeek(
      [
        { startedAt: "2026-12-01T12:00:00Z", minutes: 45, interruptions: 1 },
        // 01h30 de 02/12 em UTC ainda é 01/12 em São Paulo.
        { startedAt: "2026-12-02T01:30:00Z", minutes: 30, interruptions: 0 },
        { startedAt: "2026-11-20T12:00:00Z", minutes: 60, interruptions: 2 },
      ],
      week,
    );
    expect(r.days[1]).toEqual({ date: "2026-12-01", minutes: 75 });
    expect(r).toMatchObject({ totalMin: 75, sessions: 2, interruptions: 1 });
  });
});

describe("projetos em andamento", () => {
  it("só ativos, cancelados fora da conta, ordenados pelo progresso", () => {
    const r = projectProgress(
      [
        { id: "p1", name: "Clube de Cartas", status: "ativo", archived: false },
        { id: "p2", name: "Pausado", status: "pausado", archived: false },
        { id: "p3", name: "Capas", status: "ativo", archived: false },
      ],
      [
        { projectId: "p1", status: "concluida" },
        { projectId: "p1", status: "na_fila" },
        { projectId: "p1", status: "cancelada" },
        { projectId: "p3", status: "concluida" },
      ],
    );
    expect(r.map((p) => [p.name, p.done, p.total, p.percent])).toEqual([
      ["Capas", 1, 1, 100],
      ["Clube de Cartas", 1, 2, 50],
    ]);
  });
});

describe("minicalendário", () => {
  it("dezembro de 2026 começa na terça e cabe em 5 semanas", () => {
    const g = monthGrid("2026-12-04");
    expect(g).toHaveLength(5);
    expect(g[0]![0]).toEqual({ date: "2026-11-30", inMonth: false });
    expect(g[0]![1]).toEqual({ date: "2026-12-01", inMonth: true });
    expect(g[4]![6]).toEqual({ date: "2027-01-03", inMonth: false });
  });

  it("intervalo e troca de mês, inclusive na virada do ano", () => {
    expect(monthRange("2026-02-10")).toEqual({ first: "2026-02-01", last: "2026-02-28" });
    expect(monthRange("2026-12-31")).toEqual({ first: "2026-12-01", last: "2026-12-31" });
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});

describe("linha do dia", () => {
  it("ordena por horário e deixa tarefas sem horário no fim", () => {
    const r = dayLine(
      [{ id: "w", title: "Trabalho", start: 480, end: 840, kind: "trabalho" }],
      [
        { id: "t1", title: "Sem hora", time: null, estimatedMin: 30, done: false },
        { id: "t2", title: "Bordar", time: 960, estimatedMin: 45, done: true },
      ],
    );
    expect(r.map((i) => [i.title, i.start, i.end])).toEqual([
      ["Trabalho", 480, 840],
      ["Bordar", 960, 1005],
      ["Sem hora", null, null],
    ]);
  });
});
