import type { AreaView, BlockView } from "@/components/calendar/types";
import type { ChecklistStep, ItemSource, ItemStatus, OccurrenceStatus, Task, Theme } from "@/lib/scheduler/types";

export interface ItemView {
  id: string;
  title: string;
  start: number;
  end: number;
  source: ItemSource;
  status: ItemStatus;
  taskId: string | null;
  occurrenceId: string | null;
  blockId: string | null;
  theme: Theme | null;
  date: string;
}

export interface BlockPlanView {
  block: BlockView;
  date: string;
  instanceId: string | null;
  instanceStatus: ItemStatus | null;
  focus: string | null;
  checklist: ChecklistStep[];
  children: ItemView[];
  freeMinutes: number;
  specStatus: "vago" | "especificado" | null;
}

export interface UnplacedView {
  occurrenceId: string;
  title: string;
  durationMin: number;
  plannedDate: string;
  status: OccurrenceStatus;
}

export interface DayPlanView {
  date: string;
  blocks: BlockPlanView[];
  loose: ItemView[];
  unplaced: UnplacedView[];
  load: { plannedMin: number; capacityMin: number; freeMin: number; over: boolean };
}

export interface TaskView extends Task {
  projectName: string | null;
  area: AreaView | null;
}
