import { describe, expect, it } from "vitest";
import { DEFAULT_CAPACITY, habitWeek, houseDueToday, nowState, planLoad, type Habit } from "./flex";
import { weekDates } from "./time";
import type { Occurrence, RecurringActivity } from "./types";

describe("planLoad", () => {
  it("soma o que falta de cada tarefa e compara com a capacidade", () => {
    const load = planLoad(
      [
        { estimatedMin: 60, doneMin: 20 },
        { estimatedMin: null },
        { estimatedMin: 90, done: true },
      ],
      "leve",
      DEFAULT_CAPACITY,
    );
    expect(load).toEqual({ plannedMin: 70, capacityMin: 60, remainingMin: -10, over: true, unestimated: 1 });
  });

  it("folga tem capacidade zero", () => {
    expect(planLoad([], "folga", DEFAULT_CAPACITY)).toMatchObject({ capacityMin: 0, over: false });
    expect(planLoad([{ estimatedMin: 15 }], "folga", DEFAULT_CAPACITY).over).toBe(true);
  });
});

describe("nowState", () => {
  const work = { id: "w", title: "Trabalho", start: 480, end: 840, kind: "trabalho" as const };
  const dentist = { id: "d", title: "Dentista", start: 1080, end: 1140, kind: "compromisso" as const };
  it("dentro, antes e depois das âncoras", () => {
    expect(nowState([dentist, work], 500)).toEqual({ kind: "em", anchor: work });
    expect(nowState([dentist, work], 900)).toEqual({ kind: "proximo", anchor: dentist, inMin: 180 });
    expect(nowState([work], 840)).toEqual({ kind: "livre" });
  });
});

describe("habitWeek", () => {
  const habit: Habit = { id: "h", title: "Academia", targetPerWeek: 3, areaId: null, active: true, position: 1, preferredTime: null };
  const week = weekDates("2026-12-09"); // segunda 07/12 a domingo 13/12
  it("conta feitos, o que falta e se ainda dá folga", () => {
    const w = habitWeek(habit, new Set(["2026-12-07"]), week, "2026-12-09");
    expect(w.done).toBe(1);
    expect(w.missing).toBe(2);
    expect(w.daysLeft).toBe(5);
    expect(w.tight).toBe(false);
    expect(w.days.find((d) => d.isToday)?.date).toBe("2026-12-09");
  });
  it("aperta quando faltam tantos quanto os dias restantes", () => {
    const w = habitWeek(habit, new Set(), week, "2026-12-11");
    expect(w.daysLeft).toBe(3);
    expect(w.tight).toBe(true);
  });
  it("meta cumprida", () => {
    const w = habitWeek(habit, new Set(["2026-12-07", "2026-12-08", "2026-12-09"]), week, "2026-12-09");
    expect(w).toMatchObject({ met: true, missing: 0, tight: false });
  });
});

describe("houseDueToday", () => {
  const act = (id: string, weekdays: number[], extra: Partial<RecurringActivity> = {}): RecurringActivity => ({
    id,
    title: id,
    theme: null,
    kind: "remanejavel_semana",
    weekdays: weekdays as RecurringActivity["weekdays"],
    timesPerWeek: null,
    targetIntervalDays: null,
    durationMin: 20,
    energyLevel: null,
    notes: null,
    active: true,
    areaId: null,
    preferredTime: null,
    ...extra,
  });
  const occ = (activityId: string, originalDate: string, status: Occurrence["status"], plannedDate = originalDate): Occurrence => ({
    id: `${activityId}-${originalDate}`,
    activityId,
    originalDate,
    plannedDate,
    status,
    plannedTime: null,
  });
  // 09/12/2026 é quarta-feira (3).
  const today = "2026-12-09";

  it("mostra o que vence hoje e o último atraso, uma vez só", () => {
    const list = houseDueToday([act("banheiro", [3]), act("quarto", [1, 2]), act("roupa", [6]), act("off", [3], { active: false })], [], today);
    expect(list.map((h) => [h.activityId, h.dueDate, h.overdue])).toEqual([
      ["roupa", "2026-12-05", true],
      ["quarto", "2026-12-08", true],
      ["banheiro", "2026-12-09", false],
    ]);
  });

  it("feita hoje aparece marcada; feita ou pulada antes some", () => {
    const list = houseDueToday(
      [act("banheiro", [3]), act("quarto", [2]), act("roupa", [6]), act("plantas", [1])],
      [
        occ("banheiro", today, "concluida"),
        occ("quarto", "2026-12-08", "concluida", today),
        occ("roupa", "2026-12-05", "cancelada"),
        occ("plantas", "2026-12-07", "concluida"),
      ],
      today,
    );
    expect(list.map((h) => [h.activityId, h.status])).toEqual([
      ["quarto", "feita"],
      ["banheiro", "feita"],
    ]);
  });

  it("ocorrência pendente antiga continua aparecendo", () => {
    const list = houseDueToday([act("banheiro", [3])], [occ("banheiro", today, "pendente")], today);
    expect(list[0]?.status).toBe("pendente");
  });
});

describe("houseDueToday — horários e cuidados (decisão 78)", () => {
  const base: RecurringActivity = {
    id: "a",
    title: "Lavar louça",
    theme: "casa",
    kind: "remanejavel_semana",
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    timesPerWeek: null,
    targetIntervalDays: null,
    durationMin: 15,
    energyLevel: null,
    notes: null,
    active: true,
    areaId: null,
    preferredTime: null,
  };
  const today = "2026-12-07";

  it("cuidado é o tema pessoal; o horário do dia vale mais que o padrão", () => {
    const banho = { ...base, id: "banho", title: "Tomar banho", theme: "pessoal" as const, preferredTime: "19:00" };
    const louca = { ...base, id: "louca", preferredTime: "13:00" };
    const occ: Occurrence = { id: "o", activityId: "louca", originalDate: today, plannedDate: today, status: "pendente", plannedTime: "16:30" };
    const list = houseDueToday([banho, louca], [occ], today);
    expect(list.map((h) => [h.activityId, h.kind, h.time, h.timeIsToday])).toEqual([
      ["louca", "casa", "16:30", true],
      ["banho", "cuidado", "19:00", false],
    ]);
  });

  it("sem horário fica depois dos com horário", () => {
    const list = houseDueToday([{ ...base, id: "x", title: "A" }, { ...base, id: "y", title: "B", preferredTime: "22:00" }], [], today);
    expect(list.map((h) => h.activityId)).toEqual(["y", "x"]);
  });
});
