import { describe, expect, it } from "vitest";
import { blocksForWeekday, findRoutineConflicts, weekdayAssignmentIssues } from "@/lib/scheduler/routine";
import { parseHHMM } from "@/lib/scheduler/time";
import { WEEKDAYS } from "@/lib/scheduler/types";
import { ROTINA_BASE, rotinaBaseSchema, seedToRoutine, toSeedPayload } from "./rotina-base";

const routine = seedToRoutine();

describe("integridade da rotina-base", () => {
  it("passa na validação do schema", () => {
    expect(rotinaBaseSchema.safeParse(ROTINA_BASE).success).toBe(true);
  });

  it("não tem sobreposições em nenhum dia da semana", () => {
    expect(findRoutineConflicts(routine)).toEqual([]);
  });

  it("cada dia da semana pertence a exatamente um perfil", () => {
    expect(weekdayAssignmentIssues(routine.profiles)).toEqual({ missing: [], duplicated: [] });
  });

  it("todo dia tem as refeições do Asta e o jantar", () => {
    for (const day of WEEKDAYS) {
      const titles = blocksForWeekday(routine, day).map((b) => b.title);
      expect(titles.filter((t) => t === "Alimentar Asta")).toHaveLength(2);
      expect(titles).toContain("Alimentar Asta e tomar remédios");
      expect(titles).toContain("Jantar");
    }
  });

  it("estudos começam depois da refeição do Asta das 17:00, sem sobrepor", () => {
    for (const day of [1, 2, 3, 4, 5] as const) {
      const blocks = blocksForWeekday(routine, day);
      const asta = blocks.find((b) => b.title === "Alimentar Asta" && b.start === parseHHMM("17:00"))!;
      const estudos = blocks.find((b) => b.theme === "estudos")!;
      expect(estudos.start).toBeGreaterThanOrEqual(asta.end);
      expect(estudos.end - estudos.start).toBe(120);
    }
  });

  it("aplica as confirmações da usuária (jantar 20:45–21:30, Asta 22:00, dobrar roupas na segunda)", () => {
    for (const day of WEEKDAYS) {
      const blocks = blocksForWeekday(routine, day);
      const preparo = blocks.find((b) => b.title === "Preparo do jantar")!;
      expect([preparo.start, preparo.end, preparo.kind]).toEqual([parseHHMM("20:45"), parseHHMM("21:30"), "remanejavel_dia"]);
      const ultima = blocks.filter((b) => b.title === "Alimentar Asta").at(-1)!;
      expect([ultima.start, ultima.kind]).toEqual([parseHHMM("22:00"), "ancora_fixa"]);
    }
    expect(ROTINA_BASE.recurring.find((r) => r.title === "Dobrar roupas")?.weekdays).toEqual([1]);
  });

  it("plantas: 2x por semana (terça e sábado) com intervalo ideal de 3 dias", () => {
    const plantas = ROTINA_BASE.recurring.find((r) => r.title === "Regar plantas")!;
    expect(plantas).toMatchObject({ weekdays: [2, 6], timesPerWeek: 2, targetIntervalDays: 3 });
    expect(plantas.notes).toContain("80 mL");
  });

  it("tarefas domésticas são remanejáveis na semana com tema casa", () => {
    for (const r of ROTINA_BASE.recurring) {
      expect(r.theme).toBe("casa");
      expect(r.kind).toBe("remanejavel_semana");
    }
  });

  it("curva de energia cobre o dia inteiro, sem buracos nem sobreposições", () => {
    const bands = ROTINA_BASE.preferences.energyCurve.map((b) => ({ start: parseHHMM(b.start), end: parseHHMM(b.end) }));
    expect(bands[0]!.start).toBe(0);
    expect(bands.at(-1)!.end).toBe(1440);
    for (let i = 1; i < bands.length; i++) expect(bands[i]!.start).toBe(bands[i - 1]!.end);
  });

  it("energia 5 fica em 08:00–09:30 (decisão 58)", () => {
    const top = ROTINA_BASE.preferences.energyCurve.filter((b) => b.level === 5);
    expect(top).toEqual([{ start: "08:00", end: "09:30", level: 5 }]);
  });

  it("gera o payload snake_case esperado pela função SQL", () => {
    const payload = toSeedPayload();
    expect(payload.profiles.map((p) => p.key)).toEqual(["standard", "thursday_exception", "weekend_light"]);
    expect(payload.profiles[0]!.blocks[0]).toEqual({
      title: "Alimentar Asta e tomar remédios",
      weekdays: null,
      start_time: "06:00",
      end_time: "06:15",
      kind: "ancora_fixa",
      theme: null,
      energy_level: 2,
      accepts_tasks: false,
      active: true,
      notes: null,
      is_habit: false,
    });
    expect(payload.preferences.timezone).toBe("America/Sao_Paulo");
  });
});

describe("Fase 2A na rotina-base", () => {
  it("bloco Casa pela manhã: 07:40–08:00 nos dias úteis e 09:30–11:00 no fim de semana", () => {
    for (const day of WEEKDAYS) {
      const casa = blocksForWeekday(routine, day).filter((b) => b.theme === "casa");
      expect(casa).toHaveLength(1);
      const expected = day <= 5 ? [460, 480] : [570, 660];
      expect([casa[0]!.start, casa[0]!.end, casa[0]!.acceptsTasks]).toEqual([...expected, true]);
    }
  });

  it("capacidade semanal dos blocos Casa cobre as tarefas de casa", () => {
    const capacity = WEEKDAYS.flatMap((d) => blocksForWeekday(routine, d).filter((b) => b.theme === "casa")).reduce(
      (s, b) => s + (b.end - b.start),
      0,
    );
    const needed = ROTINA_BASE.recurring.reduce((s, r) => s + r.durationMin * r.weekdays.length, 0);
    expect(capacity).toBe(280);
    expect(capacity).toBeGreaterThanOrEqual(needed);
  });

  it("hábitos padrão: páginas matinais e academia; blocos pessoais sensíveis nunca", () => {
    const habits = new Set(routine.blocks.filter((b) => b.isHabit).map((b) => b.title));
    expect([...habits].sort()).toEqual(["Academia / exercício", "Páginas matinais"]);
    expect(routine.blocks.find((b) => b.title === "Alimentar Asta e tomar remédios")?.isHabit).toBe(false);
  });
});
