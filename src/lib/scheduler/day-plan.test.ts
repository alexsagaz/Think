import { describe, expect, it } from "vitest";
import { seedToRoutine } from "@/lib/seed/rotina-base";
import { buildDayPlan, pendingReview } from "./day-plan";
import { projectDay } from "./projection";
import type { DayItem } from "./types";

const routine = seedToRoutine();
const day = projectDay(routine, "2026-11-30"); // segunda
const tematico = day.items.find((i) => i.block.title.startsWith("Bloco temático"))!.block;
const hobby = day.items.find((i) => i.block.title === "Hobby ou leitura")!.block;
const casa = day.items.find((i) => i.block.title === "Casa")!.block;

const item = (over: Partial<DayItem>): DayItem => ({
  id: "i",
  date: "2026-11-30",
  start: 0,
  end: 0,
  source: "tarefa",
  blockId: null,
  taskId: null,
  occurrenceId: null,
  title: "x",
  theme: null,
  status: "planejado",
  focus: null,
  checklist: [],
  ...over,
});

describe("plano do dia", () => {
  it("bloco produtivo sem nada é vago; com atividade ou tarefa é especificado", () => {
    const plan = buildDayPlan(day, [
      item({ id: "inst", source: "rotina", blockId: hobby.id, start: hobby.start, end: hobby.end, focus: "Ler 20 páginas" }),
      item({ id: "t", blockId: tematico.id, start: 570, end: 615, taskId: "task" }),
    ]);
    const get = (id: string) => plan.blocks.find((b) => b.block.id === id)!;
    expect(get(hobby.id).specStatus).toBe("especificado");
    expect(get(tematico.id).specStatus).toBe("especificado");
    expect(get(tematico.id).freeMinutes).toBe(45);
    expect(get(casa.id).specStatus).toBe("vago");
    // âncora não tem status de especificação
    expect(plan.blocks.find((b) => b.block.title === "Jantar")!.specStatus).toBeNull();
  });

  it("itens fora de blocos aparecem como avulsos; outras datas são ignoradas", () => {
    const plan = buildDayPlan(day, [
      item({ id: "solto", source: "recorrencia", start: 990, end: 1010 }),
      item({ id: "outro", date: "2026-12-01", blockId: casa.id }),
    ]);
    expect(plan.looseItems.map((i) => i.id)).toEqual(["solto"]);
    expect(plan.blocks.flatMap((b) => b.children)).toEqual([]);
  });

  it("invariante 7: itens passados sem registro ficam pendentes de revisão", () => {
    const items = [
      item({ id: "a", date: "2026-11-28", source: "tarefa" }),
      item({ id: "b", date: "2026-11-28", source: "recorrencia", status: "concluido" }),
      item({ id: "c", date: "2026-11-30", source: "tarefa" }),
      item({ id: "d", date: "2026-11-27", source: "rotina" }),
    ];
    expect(pendingReview(items, "2026-11-30").map((i) => i.id)).toEqual(["a"]);
  });
});
