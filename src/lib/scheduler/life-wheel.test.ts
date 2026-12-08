import { describe, expect, it } from "vitest";
import {
  areaStats,
  averageScore,
  axisPoint,
  lastMonthStarts,
  NO_AREA,
  periodEnd,
  previousMonthStart,
  previousWeekStart,
  rootAreaId,
  scorePolygon,
  timeShare,
  wheelAreas,
} from "./life-wheel";

const area = (id: string, extra: Partial<{ parentId: string | null; archived: boolean; hiddenInStats: boolean; position: number }> = {}) => ({
  id,
  name: id,
  parentId: null,
  archived: false,
  hiddenInStats: false,
  position: 0,
  ...extra,
});

describe("áreas da roda", () => {
  it("só primeiro nível, ativas e visíveis, em ordem", () => {
    const list = [
      area("b", { position: 2 }),
      area("a", { position: 1 }),
      area("sub", { parentId: "a" }),
      area("arq", { archived: true }),
      area("esc", { hiddenInStats: true }),
    ];
    expect(wheelAreas(list).map((a) => a.id)).toEqual(["a", "b"]);
  });

  it("subárea vai para a mãe", () => {
    const parentOf = new Map<string, string | null>([
      ["proj", null],
      ["ybs", "proj"],
    ]);
    expect(rootAreaId("ybs", parentOf)).toBe("proj");
    expect(rootAreaId("proj", parentOf)).toBe("proj");
    expect(rootAreaId("desconhecida", parentOf)).toBe("desconhecida");
    expect(rootAreaId(null, parentOf)).toBeNull();
  });
});

describe("areaStats", () => {
  it("soma tempo, casa, tarefas e hábitos por área de primeiro nível", () => {
    const parentOf = new Map<string, string | null>([
      ["proj", null],
      ["ybs", "proj"],
      ["casa", null],
    ]);
    const stats = areaStats(
      {
        sessions: [
          { areaId: "ybs", minutes: 45 },
          { areaId: "proj", minutes: 15 },
          { areaId: null, minutes: 10 },
        ],
        house: [{ areaId: "casa", minutes: 30 }],
        tasksDone: [{ areaId: "ybs" }, { areaId: "casa" }],
        habitChecks: [{ areaId: "casa" }, { areaId: "casa" }],
      },
      parentOf,
    );
    expect(stats.get("proj")).toEqual({ minutes: 60, focusMin: 60, houseMin: 0, tasksDone: 1, habitChecks: 0 });
    expect(stats.get("casa")).toEqual({ minutes: 30, focusMin: 0, houseMin: 30, tasksDone: 1, habitChecks: 2 });
    expect(stats.get(NO_AREA)!.minutes).toBe(10);
    const share = timeShare(stats);
    expect(share.get("proj")).toBeCloseTo(0.6);
    expect(timeShare(new Map()).size).toBe(0);
  });
});

describe("períodos", () => {
  it("semana e mês anteriores", () => {
    expect(previousWeekStart("2026-12-08")).toBe("2026-11-30");
    expect(previousWeekStart("2026-12-13")).toBe("2026-11-30");
    expect(previousMonthStart("2026-01-15")).toBe("2025-12-01");
    expect(lastMonthStarts("2026-02-10", 3)).toEqual(["2025-12-01", "2026-01-01", "2026-02-01"]);
  });

  it("fim do período", () => {
    expect(periodEnd("semana", "2026-12-07")).toBe("2026-12-13");
    expect(periodEnd("mes", "2026-02-01")).toBe("2026-02-28");
    expect(periodEnd("mes", "2026-12-01")).toBe("2026-12-31");
  });
});

describe("geometria", () => {
  it("primeiro eixo no topo", () => {
    const p = axisPoint(0, 8, 100, 0, 0);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(-100);
  });

  it("polígono: nota 10 na borda, sem nota no centro", () => {
    expect(scorePolygon([10, null], 100, 0, 0)).toBe("0.0,-100.0 0.0,0.0");
  });

  it("média ignora sem nota", () => {
    expect(averageScore([7, null, 8])).toBe(7.5);
    expect(averageScore([null])).toBeNull();
  });
});

describe("activityBetween", () => {
  it("filtra por data e descarta o que não tem data", async () => {
    const { activityBetween } = await import("./life-wheel");
    const a = activityBetween(
      {
        sessions: [
          { areaId: "x", minutes: 10, date: "2026-11-30" },
          { areaId: "x", minutes: 20, date: "2026-12-01" },
          { areaId: "x", minutes: 5 },
        ],
        house: [],
        tasksDone: [{ areaId: "x", date: "2026-12-31" }],
        habitChecks: [{ areaId: "x", date: "2027-01-01" }],
      },
      "2026-12-01",
      "2026-12-31",
    );
    expect(a.sessions.map((s) => s.minutes)).toEqual([20]);
    expect(a.tasksDone).toHaveLength(1);
    expect(a.habitChecks).toHaveLength(0);
  });
});
