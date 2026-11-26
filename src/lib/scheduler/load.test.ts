import { describe, expect, it } from "vitest";
import { seedToRoutine } from "@/lib/seed/rotina-base";
import { buildDayPlan } from "./day-plan";
import { dayLoad } from "./load";
import { projectDay } from "./projection";
import type { DayItem } from "./types";

const routine = seedToRoutine();
const day = projectDay(routine, "2026-11-30"); // segunda
const tematico = day.items.find((i) => i.block.title.startsWith("Bloco temático"))!.block;

const item = (over: Partial<DayItem>): DayItem => ({
  id: "i",
  date: "2026-11-30",
  start: 570,
  end: 600,
  source: "tarefa",
  blockId: tematico.id,
  taskId: "t",
  occurrenceId: null,
  title: "x",
  theme: null,
  status: "planejado",
  focus: null,
  checklist: [],
  ...over,
});

describe("carga do dia", () => {
  it("capacidade é o tempo dos blocos produtivos; sem nada planejado, carga zero", () => {
    const load = dayLoad(buildDayPlan(day, []));
    // segunda: casa 20 + temático 90 + hobby 60 + estudos 120
    expect(load.capacityMin).toBe(290);
    expect(load).toMatchObject({ plannedMin: 0, freeMin: 290, over: false, ratio: 0 });
  });

  it("soma encaixes nos blocos e fora deles, ignorando cancelados e adiados", () => {
    const load = dayLoad(
      buildDayPlan(day, [
        item({ id: "a" }),
        item({ id: "b", start: 600, end: 630, status: "cancelado" }),
        item({ id: "c", blockId: null, start: 1200, end: 1230, source: "recorrencia" }),
      ]),
    );
    expect(load.plannedMin).toBe(60);
    expect(load.freeMin).toBe(260);
  });

  it("avisa excesso quando o planejado passa da capacidade", () => {
    const loose = Array.from({ length: 10 }, (_, i) => item({ id: `l${i}`, blockId: null, start: 1200, end: 1230 }));
    expect(dayLoad(buildDayPlan(day, loose)).over).toBe(true);
  });
});
