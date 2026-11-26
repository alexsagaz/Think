import { freeMinutes } from "./capacity";
import type { DayPlan } from "./day-plan";

export interface DayLoad {
  /** Minutos planejados (tarefas e casa encaixadas, sem os cancelados/adiados). */
  plannedMin: number;
  /** Tempo total dos blocos que recebem tarefas. */
  capacityMin: number;
  /** Tempo livre que sobra nos blocos. */
  freeMin: number;
  /** Planejado acima da capacidade (inclui encaixes fora dos blocos). */
  over: boolean;
  /** Fração 0–1+ (pode passar de 1). */
  ratio: number;
}

const active = (s: string) => s !== "cancelado" && s !== "adiado";

/** Carga do dia: minutos planejados × tempo dos blocos produtivos. */
export function dayLoad(plan: DayPlan): DayLoad {
  const productive = plan.blocks.filter((b) => b.block.acceptsTasks);
  const capacityMin = productive.reduce((s, b) => s + (b.block.end - b.block.start), 0);
  const inBlocks = productive.flatMap((b) => b.children.filter((c) => active(c.status)));
  const loose = plan.looseItems.filter((i) => active(i.status));
  const plannedMin = [...inBlocks, ...loose].reduce((s, i) => s + (i.end - i.start), 0);
  const freeMin = productive.reduce(
    (s, b) => s + freeMinutes(b.block, b.children.filter((c) => active(c.status))),
    0,
  );
  return {
    plannedMin,
    capacityMin,
    freeMin,
    over: plannedMin > capacityMin,
    ratio: capacityMin ? plannedMin / capacityMin : plannedMin > 0 ? Infinity : 0,
  };
}
