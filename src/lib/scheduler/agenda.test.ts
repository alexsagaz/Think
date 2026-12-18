import { describe, expect, it } from "vitest";
import { agendaReduce, daySummary, groupByDate, type AgendaDay, type AgendaState, type AgendaTask } from "./agenda";

const task = (id: string, extra: Partial<AgendaTask> = {}): AgendaTask => ({
  id,
  title: id,
  estimatedMin: 30,
  doneMin: 0,
  plannedTime: null,
  done: false,
  projectName: null,
  deadline: null,
  ...extra,
});

const day = (date: string, extra: Partial<AgendaDay> = {}): AgendaDay => ({ date, level: "normal", tasks: [], appointments: [], reminders: [], ...extra });

const base = (): AgendaState => ({
  days: {
    "2026-12-08": day("2026-12-08", { tasks: [task("a", { plannedTime: "09:00" })] }),
    "2026-12-09": day("2026-12-09"),
  },
  queue: [task("q")],
});

describe("agendaReduce", () => {
  it("move da fila para um dia", () => {
    const s = agendaReduce(base(), { type: "move", id: "q", to: "2026-12-09" });
    expect(s.queue).toHaveLength(0);
    expect(s.days["2026-12-09"]!.tasks.map((t) => t.id)).toEqual(["q"]);
  });

  it("move entre dias e limpa o horário", () => {
    const s = agendaReduce(base(), { type: "move", id: "a", to: "2026-12-09" });
    expect(s.days["2026-12-08"]!.tasks).toHaveLength(0);
    expect(s.days["2026-12-09"]!.tasks[0]).toMatchObject({ id: "a", plannedTime: null });
  });

  it("tirar do dia volta para o topo da fila", () => {
    const s = agendaReduce(base(), { type: "move", id: "a", to: null });
    expect(s.queue.map((t) => t.id)).toEqual(["a", "q"]);
  });

  it("dia fora da tela: só some da origem", () => {
    const s = agendaReduce(base(), { type: "move", id: "a", to: "2027-01-20" });
    expect(Object.values(s.days).flatMap((d) => d.tasks)).toHaveLength(0);
    expect(s.queue.map((t) => t.id)).toEqual(["q"]);
  });

  it("concluir e nível", () => {
    let s = agendaReduce(base(), { type: "done", id: "a", done: true });
    s = agendaReduce(s, { type: "level", date: "2026-12-08", level: "leve" });
    expect(s.days["2026-12-08"]).toMatchObject({ level: "leve", tasks: [{ id: "a", done: true }] });
  });

  it("compromissos ficam em ordem de horário e podem sair", () => {
    let s = agendaReduce(base(), { type: "add-appointment", date: "2026-12-08", appointment: { id: "c2", title: "Dentista", start: 900, end: 960 } });
    s = agendaReduce(s, { type: "add-appointment", date: "2026-12-08", appointment: { id: "c1", title: "Café", start: 480, end: 540 } });
    expect(s.days["2026-12-08"]!.appointments.map((a) => a.id)).toEqual(["c1", "c2"]);
    s = agendaReduce(s, { type: "remove-appointment", id: "c1" });
    expect(s.days["2026-12-08"]!.appointments.map((a) => a.id)).toEqual(["c2"]);
  });

  it("lembrete marcado", () => {
    const start = base();
    start.days["2026-12-09"]!.reminders = [{ id: "r", title: "Pagar luz", time: null, done: false }];
    const s = agendaReduce(start, { type: "reminder", id: "r", done: true });
    expect(s.days["2026-12-09"]!.reminders[0]!.done).toBe(true);
  });
});

describe("daySummary e groupByDate", () => {
  it("conta o que está em aberto", () => {
    const d = day("2026-12-08", {
      tasks: [task("a"), task("b", { done: true })],
      appointments: [{ id: "c", title: "x", start: 0, end: 30 }],
      reminders: [{ id: "r", title: "y", time: null, done: true }],
    });
    expect(daySummary(d)).toEqual({ appointments: 1, openTasks: 1, doneTasks: 1, openReminders: 0, empty: false });
    expect(daySummary(day("2026-12-10")).empty).toBe(true);
  });

  it("agrupa por data e ignora sem data", () => {
    const g = groupByDate([{ d: "x" }, { d: null }, { d: "x" }, { d: "y" }], (i) => i.d);
    expect([...g.entries()].map(([k, v]) => [k, v.length])).toEqual([
      ["x", 2],
      ["y", 1],
    ]);
  });
});
