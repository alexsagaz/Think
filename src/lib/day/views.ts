/** Montagem das visões por data (servidor → componentes). Sem rede. */
import type { BlockPlanView, DayPlanView, ItemView, TaskView, UnplacedView } from "@/components/day/types";
import { areaViewOf, toBlockView } from "@/lib/calendar/views";
import type { Project } from "@/lib/db/schemas";
import { buildDayPlan } from "@/lib/scheduler/day-plan";
import { dayLoad } from "@/lib/scheduler/load";
import type { ProjectedDay } from "@/lib/scheduler/projection";
import { addDays } from "@/lib/scheduler/time";
import type { Area, DayItem, Occurrence, RecurringActivity, Routine, Task } from "@/lib/scheduler/types";

export function toItemView(i: DayItem): ItemView {
  return {
    id: i.id,
    title: i.title,
    start: i.start,
    end: i.end,
    source: i.source,
    status: i.status,
    taskId: i.taskId,
    occurrenceId: i.occurrenceId,
    blockId: i.blockId,
    theme: i.theme,
    date: i.date,
  };
}

/** Tarefas de casa sem encaixe planejado (pendentes ou adiadas). */
export function unplacedOccurrences(
  occurrences: readonly Occurrence[],
  items: readonly DayItem[],
  activities: readonly RecurringActivity[],
  filter: (o: Occurrence) => boolean,
): UnplacedView[] {
  const placed = new Set(items.filter((i) => i.occurrenceId && i.status === "planejado").map((i) => i.occurrenceId));
  return occurrences
    .filter((o) => (o.status === "pendente" || o.status === "adiada") && !placed.has(o.id) && filter(o))
    .map((o) => {
      const a = activities.find((x) => x.id === o.activityId);
      return {
        occurrenceId: o.id,
        title: a?.title ?? "Tarefa de casa",
        durationMin: a?.durationMin ?? 15,
        plannedDate: o.plannedDate,
        status: o.status,
      };
    })
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.title.localeCompare(b.title));
}

export function toDayPlanView(
  day: ProjectedDay,
  routine: Routine,
  items: readonly DayItem[],
  unplaced: UnplacedView[],
): DayPlanView {
  const plan = buildDayPlan(day, items);
  const blocks: BlockPlanView[] = plan.blocks.map((b) => ({
    block: toBlockView(b.block, routine),
    date: day.date,
    instanceId: b.instance?.id ?? null,
    instanceStatus: b.instance?.status ?? null,
    focus: b.instance?.focus ?? null,
    checklist: b.instance?.checklist ?? [],
    children: b.children.map(toItemView),
    freeMinutes: b.freeMinutes,
    specStatus: b.specStatus,
  }));
  const load = dayLoad(plan);
  return {
    date: day.date,
    blocks,
    loose: plan.looseItems.map(toItemView),
    unplaced,
    load: { plannedMin: load.plannedMin, capacityMin: load.capacityMin, freeMin: load.freeMin, over: load.over },
  };
}

/** Pendências de casa visíveis num dia: do próprio dia e de até 6 dias antes. */
export function carryForwardFilter(date: string) {
  const from = addDays(date, -6);
  return (o: Occurrence) => o.plannedDate <= date && o.plannedDate >= from;
}

export function toTaskViews(tasks: readonly Task[], projects: readonly Project[], areas: readonly Area[] = []): TaskView[] {
  return tasks.map((t) => ({
    ...t,
    projectName: projects.find((p) => p.id === t.projectId)?.name ?? null,
    area: areaViewOf(t.areaId, areas),
  }));
}
