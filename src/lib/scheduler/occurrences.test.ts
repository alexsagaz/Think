import { describe, expect, it } from "vitest";
import { generateWeekOccurrences } from "./occurrences";
import { weekDates } from "./time";
import type { RecurringActivity } from "./types";

const act = (over: Partial<RecurringActivity>): RecurringActivity => ({
  id: "x",
  title: "X",
  theme: "casa",
  preferredTime: null,
  kind: "remanejavel_semana",
  weekdays: [1],
  timesPerWeek: 1,
  targetIntervalDays: null,
  durationMin: 20,
  energyLevel: 2,
  notes: null,
  active: true,
  areaId: null,
  ...over,
});
const week = weekDates("2026-11-30"); // seg 30/11 … dom 06/12

describe("ocorrências da semana", () => {
  it("gera uma por dia previsto, ligada à mesma atividade", () => {
    const res = generateWeekOccurrences([act({ id: "aspirar", weekdays: [1, 2] })], week, []);
    expect(res).toEqual([
      { activityId: "aspirar", originalDate: "2026-11-30", plannedDate: "2026-11-30" },
      { activityId: "aspirar", originalDate: "2026-12-01", plannedDate: "2026-12-01" },
    ]);
  });

  it("invariante 5: não duplica o que já existe (histórico preservado)", () => {
    const existing = [{ activityId: "aspirar", originalDate: "2026-11-30", plannedDate: "2026-11-30", status: "concluida" as const }];
    const res = generateWeekOccurrences([act({ id: "aspirar", weekdays: [1, 2] })], week, existing);
    expect(res.map((r) => r.originalDate)).toEqual(["2026-12-01"]);
  });

  it("plantas: mantém ~3 dias de intervalo depois de um adiamento", () => {
    const plantas = act({ id: "plantas", weekdays: [2, 6], targetIntervalDays: 3 });
    // terça adiada para quinta (03/12) → sábado (05/12) fica a 2 dias: ok (mínimo 2)
    const ok = generateWeekOccurrences([plantas], week, [
      { activityId: "plantas", originalDate: "2026-12-01", plannedDate: "2026-12-03", status: "adiada" },
    ]);
    expect(ok).toEqual([{ activityId: "plantas", originalDate: "2026-12-05", plannedDate: "2026-12-05" }]);
    // terça adiada para sexta (04/12) → sábado seria 1 dia depois: empurra para domingo
    const pushed = generateWeekOccurrences([plantas], week, [
      { activityId: "plantas", originalDate: "2026-12-01", plannedDate: "2026-12-04", status: "adiada" },
    ]);
    expect(pushed).toEqual([{ activityId: "plantas", originalDate: "2026-12-05", plannedDate: "2026-12-06" }]);
  });

  it("ignora atividades inativas", () => {
    expect(generateWeekOccurrences([act({ active: false })], week, [])).toEqual([]);
  });
});
