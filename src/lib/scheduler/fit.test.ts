import { describe, expect, it } from "vitest";
import { checkTaskFit, compareTasks, energyAvailable, suggestTasks } from "./fit";
import type { EnergyBand, Task } from "./types";

const curve: EnergyBand[] = [
  { start: 0, end: 540, level: 3 },
  { start: 540, end: 720, level: 4 },
  { start: 1260, end: 1440, level: 1 },
];
const tematico = { start: 570, end: 660, areaId: "art" };
const noite = { start: 1290, end: 1320, areaId: "art" };

const task = (over: Partial<Task> = {}): Task => ({
  id: over.id ?? "t1",
  title: "Bordar a peça",
  notes: null,
  theme: null,
  areaId: "art",
  projectId: null,
  priority: 3,
  energyLevel: 3,
  estimatedMin: 45,
  deadlineAt: null,
  divisibility: "nao_divisivel",
  minSessionMin: null,
  status: "na_fila",
  timesPostponed: 0,
  queuedAt: "2026-11-20T12:00:00Z",
  doneMin: 0,
  plannedFor: null,
  plannedTime: null,
  planPosition: 0,
  completedAt: null,
  followUpStatus: "nao_iniciada",
  waitingFor: null,
  waitingSince: null,
  followUpOn: null,
  blockedReason: null,
  nextAction: null,
  doneCriteria: null,
  waitDays: null,
  startOn: null,
  steps: [],
  dependsOn: [],
  releasedAt: null,
  ...over,
});

describe("compatibilidade de tarefa com bloco", () => {
  it("energia disponível é a menor faixa que toca o bloco", () => {
    expect(energyAvailable(curve, 570, 660)).toBe(4);
    expect(energyAvailable(curve, 500, 600)).toBe(3);
  });

  it("aceita tarefa compatível e sugere o trecho", () => {
    expect(checkTaskFit(task(), tematico, curve, [])).toEqual({ ok: true, issues: [], slot: { start: 570, end: 615 } });
  });

  it("invariante 4: energia alta nunca cabe à noite; tema é estrito", () => {
    expect(checkTaskFit(task({ energyLevel: 4 }), noite, curve, []).issues).toContain("energia");
    expect(checkTaskFit(task({ areaId: "est" }), tematico, curve, []).issues).toContain("tema");
  });

  it("tarefa a completar e falta de tempo aparecem como motivo", () => {
    expect(checkTaskFit(task({ energyLevel: null }), tematico, curve, []).issues).toContain("incompleta");
    expect(checkTaskFit(task({ estimatedMin: 120 }), tematico, curve, []).issues).toContain("tempo");
  });

  it("invariante 6: divisível usa o que falta (progresso preservado)", () => {
    const t = task({ estimatedMin: 150, doneMin: 100, divisibility: "divisivel", minSessionMin: 20 });
    expect(checkTaskFit(t, tematico, curve, []).slot).toEqual({ start: 570, end: 620 });
    const grande = task({ estimatedMin: 200, divisibility: "divisivel", minSessionMin: 30 });
    expect(checkTaskFit(grande, tematico, curve, [{ start: 570, end: 600 }]).slot).toEqual({ start: 600, end: 660 });
  });

  it("sugestões seguem prazo, prioridade e adiamentos", () => {
    const tasks = [
      task({ id: "a", priority: 2 }),
      task({ id: "b", deadlineAt: "2026-11-28T12:00:00Z", priority: 4 }),
      task({ id: "c", priority: 2, timesPostponed: 2 }),
      task({ id: "d", areaId: "edi" }),
      task({ id: "e", status: "agendada" }),
    ];
    expect(suggestTasks(tasks, tematico, curve, []).map((t) => t.id)).toEqual(["b", "c", "a"]);
    expect([...tasks].sort(compareTasks)[0]!.id).toBe("b");
  });
});
