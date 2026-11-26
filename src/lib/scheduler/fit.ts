import { firstSlot, type Span } from "./capacity";
import type { EnergyBand, EnergyLevel, RoutineBlock, Task } from "./types";

/** Energia disponível num trecho: a menor faixa da curva que o toca (conservador). */
export function energyAvailable(curve: readonly EnergyBand[], start: number, end: number): EnergyLevel {
  const levels = curve.filter((b) => b.start < end && start < b.end).map((b) => b.level);
  return (levels.length ? Math.min(...levels) : 1) as EnergyLevel;
}

export type FitIssue = "incompleta" | "tema" | "energia" | "tempo";

export const FIT_ISSUE_LABEL: Record<FitIssue, string> = {
  incompleta: "ainda não tem área, energia ou duração definidas",
  tema: "é de uma área diferente da do bloco",
  energia: "pede mais energia do que esse horário costuma ter",
  tempo: "não cabe no tempo livre do bloco",
};

/** Tarefa sem tema, energia ou duração ainda está "a completar". */
export function isIncomplete(task: Pick<Task, "areaId" | "energyLevel" | "estimatedMin">): boolean {
  return task.areaId === null || task.energyLevel === null || task.estimatedMin === null;
}

export function remainingMinutes(task: Pick<Task, "estimatedMin" | "doneMin">): number {
  return Math.max((task.estimatedMin ?? 0) - task.doneMin, 0);
}

export interface FitResult {
  ok: boolean;
  issues: FitIssue[];
  /** Trecho sugerido dentro do bloco, se houver tempo. */
  slot: Span | null;
}

/** Compatibilidade estrita (tema, energia pela curva e tempo livre). */
export function checkTaskFit(
  task: Task,
  block: Pick<RoutineBlock, "start" | "end" | "areaId">,
  curve: readonly EnergyBand[],
  occupied: readonly Span[],
): FitResult {
  const issues: FitIssue[] = [];
  if (isIncomplete(task)) issues.push("incompleta");
  if (task.areaId !== null && task.areaId !== block.areaId) issues.push("tema");
  if (task.energyLevel !== null && task.energyLevel > energyAvailable(curve, block.start, block.end)) issues.push("energia");

  const needed = task.estimatedMin === null ? 30 : remainingMinutes(task) || task.estimatedMin;
  const minSession = task.divisibility === "divisivel" ? (task.minSessionMin ?? Math.min(needed, 30)) : undefined;
  const slot = firstSlot(block, occupied, needed, minSession);
  if (!slot) issues.push("tempo");
  return { ok: issues.length === 0, issues, slot };
}

/** Ordem determinística de sugestão: prazo, prioridade, adiamentos, antiguidade. */
export function compareTasks(a: Task, b: Task): number {
  const da = a.deadlineAt ? Date.parse(a.deadlineAt) : Number.POSITIVE_INFINITY;
  const db = b.deadlineAt ? Date.parse(b.deadlineAt) : Number.POSITIVE_INFINITY;
  return (
    da - db ||
    a.priority - b.priority ||
    b.timesPostponed - a.timesPostponed ||
    Date.parse(a.queuedAt) - Date.parse(b.queuedAt) ||
    a.id.localeCompare(b.id)
  );
}

/** Tarefas da fila que cabem no bloco, já ordenadas. */
export function suggestTasks(
  tasks: readonly Task[],
  block: Pick<RoutineBlock, "start" | "end" | "areaId">,
  curve: readonly EnergyBand[],
  occupied: readonly Span[],
  limit = 5,
): Task[] {
  return tasks
    .filter((t) => t.status === "na_fila")
    .filter((t) => checkTaskFit(t, block, curve, occupied).ok)
    .sort(compareTasks)
    .slice(0, limit);
}
