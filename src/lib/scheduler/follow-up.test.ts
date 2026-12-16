import { describe, expect, it } from "vitest";
import { dueFollowUps, followUpText, isPullable, nextOpenStep, stepsLabel, stepsProgress } from "./follow-up";
import { planLoad } from "./flex";

const settings = { leveMin: 60, normalMin: 150, cheioMin: 240, defaultLevel: "normal" as const };

describe("situação", () => {
  it("aguardando e bloqueada ficam fora de Puxar da fila", () => {
    expect(isPullable({ status: "na_fila", followUpStatus: "nao_iniciada" })).toBe(true);
    expect(isPullable({ status: "na_fila", followUpStatus: "em_andamento" })).toBe(true);
    expect(isPullable({ status: "na_fila", followUpStatus: "aguardando" })).toBe(false);
    expect(isPullable({ status: "na_fila", followUpStatus: "bloqueada" })).toBe(false);
    expect(isPullable({ status: "concluida", followUpStatus: "concluida" })).toBe(false);
  });

  it("capacidade do dia não conta tarefa pausada", () => {
    const l = planLoad(
      [
        { estimatedMin: 60 },
        { estimatedMin: 90, paused: true },
        { estimatedMin: 30, done: true },
      ],
      "normal",
      settings,
    );
    expect(l.plannedMin).toBe(60);
  });
});

describe("cobranças", () => {
  const base = { status: "na_fila", followUpStatus: "aguardando" as const, waitingFor: "a contadora" };
  it("aparecem na data e depois dela, as atrasadas primeiro", () => {
    const due = dueFollowUps(
      [
        { ...base, id: "1", title: "Guia", followUpOn: "2026-12-18" },
        { ...base, id: "2", title: "Contrato", followUpOn: "2026-12-15" },
        { ...base, id: "3", title: "Futuro", followUpOn: "2026-12-19" },
        { ...base, id: "4", title: "Sem data", followUpOn: null },
        { ...base, id: "5", title: "Não aguarda", followUpOn: "2026-12-10", followUpStatus: "em_andamento" as const },
        { ...base, id: "6", title: "Feita", followUpOn: "2026-12-10", status: "concluida" },
      ],
      "2026-12-18",
    );
    expect(due.map((d) => [d.id, d.lateDays])).toEqual([
      ["2", 3],
      ["1", 0],
    ]);
    expect(followUpText(due[1]!)).toBe("Cobrar a contadora: Guia");
  });
});

describe("etapas", () => {
  const steps = [
    { position: 2, done: false, estimatedMin: 15, title: "c" },
    { position: 0, done: true, estimatedMin: 30, title: "a" },
    { position: 1, done: false, estimatedMin: null, title: "b" },
  ];

  it("progresso, soma de referência e rótulo", () => {
    const p = stepsProgress(steps);
    expect(p).toEqual({ done: 1, total: 3, totalMin: 45, unestimated: 1, allDone: false });
    expect(stepsLabel(p)).toBe("1/3 etapas");
    expect(stepsLabel(stepsProgress([]))).toBe("");
    expect(stepsProgress([{ done: true, estimatedMin: null }]).allDone).toBe(true);
    expect(stepsProgress([]).allDone).toBe(false);
  });

  it("próxima etapa aberta segue a ordem", () => {
    expect(nextOpenStep(steps)?.title).toBe("b");
    expect(nextOpenStep(steps.map((s) => ({ ...s, done: true })))).toBeNull();
  });
});
