import { freeMinutes } from "./capacity";
import type { ProjectedDay } from "./projection";
import type { DayItem, RoutineBlock } from "./types";

export type SpecStatus = "vago" | "especificado";

export interface BlockPlan {
  block: RoutineBlock;
  instance: DayItem | null;
  children: DayItem[];
  freeMinutes: number;
  /** null para blocos que não recebem tarefas. */
  specStatus: SpecStatus | null;
}

export interface DayPlan {
  date: string;
  blocks: BlockPlan[];
  /** Tarefas ou tarefas de casa encaixadas fora de blocos do dia. */
  looseItems: DayItem[];
}

export function specStatusOf(block: RoutineBlock, instance: DayItem | null, children: DayItem[]): SpecStatus | null {
  if (!block.acceptsTasks) return null;
  const specified =
    Boolean(instance?.focus?.trim()) || (instance?.checklist.length ?? 0) > 0 || children.length > 0;
  return specified ? "especificado" : "vago";
}

/** Junta o modelo projetado da data com os itens daquela data. */
export function buildDayPlan(day: ProjectedDay, items: readonly DayItem[]): DayPlan {
  const mine = items.filter((i) => i.date === day.date);
  const blockIds = new Set(day.items.map((p) => p.block.id));

  const blocks = day.items.map(({ block }) => {
    const instance = mine.find((i) => i.source === "rotina" && i.blockId === block.id) ?? null;
    const children = mine
      .filter((i) => i.source !== "rotina" && i.blockId === block.id)
      .sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
    return {
      block,
      instance,
      children,
      freeMinutes: freeMinutes(block, children.filter((c) => c.status !== "cancelado")),
      specStatus: specStatusOf(block, instance, children),
    };
  });

  const looseItems = mine
    .filter((i) => i.source !== "rotina" && (i.blockId === null || !blockIds.has(i.blockId)))
    .sort((a, b) => a.start - b.start);

  return { date: day.date, blocks, looseItems };
}

/** Itens de dias anteriores ainda sem registro (tarefas e casa). */
export function pendingReview(items: readonly DayItem[], today: string): DayItem[] {
  return items
    .filter((i) => i.date < today && i.status === "planejado" && (i.source === "tarefa" || i.source === "recorrencia"))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}
