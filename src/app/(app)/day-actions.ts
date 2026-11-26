"use server";

import { z } from "zod";
import type { TaskView } from "@/components/day/types";
import { runAction, runQuery } from "@/lib/actions/run";
import {
  allocateTask,
  ensureBlockInstance,
  loadItems,
  placeOccurrence,
  registerExecution,
  unallocateItem,
  updateBlockInstancePlan,
} from "@/lib/db/day";
import { casaAreaId, loadPreferences, loadRecurring, loadRoutine } from "@/lib/db/routine";
import {
  allocateInputSchema,
  blockExecutionInputSchema,
  blockPlanInputSchema,
  executionInputSchema,
  type BlockPlanInput,
} from "@/lib/db/schemas";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { toTaskViews } from "@/lib/day/views";
import { firstSlot } from "@/lib/scheduler/capacity";
import { checkTaskFit, compareTasks, FIT_ISSUE_LABEL, type FitIssue } from "@/lib/scheduler/fit";
import { intervalsOverlap } from "@/lib/scheduler/overlap";
import { projectDay } from "@/lib/scheduler/projection";
import { formatHHMM, parseHHMM } from "@/lib/scheduler/time";
import type { DayItem, Routine, RoutineBlock } from "@/lib/scheduler/types";
import { DbError } from "@/lib/db/errors";
import type { ActionResult } from "./action-types";

const OUTCOME_MSG = {
  concluida: "Registrado: feito.",
  parcial: "Registrado: parcial.",
  adiada: "Registrado: adiado.",
  nao_iniciada: "Registrado: não fiz.",
  cancelada: "Registrado: cancelado (não conta como falha).",
} as const;

function blockOfDay(routine: Routine, blockId: string, date: string): RoutineBlock {
  const block = projectDay(routine, date).items.find((i) => i.block.id === blockId)?.block;
  if (!block) throw new DbError("Este bloco não acontece nessa data.");
  return block;
}

function childrenOf(items: DayItem[], blockId: string): DayItem[] {
  return items.filter((i) => i.source !== "rotina" && i.blockId === blockId && i.status !== "cancelado" && i.status !== "adiado");
}

export async function saveBlockPlanAction(input: BlockPlanInput): Promise<ActionResult> {
  const parsed = blockPlanInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Plano inválido." };
  const { blockId, date, focus, checklist } = parsed.data;
  return runAction(async ({ db, timezone }) => {
    const routine = await loadRoutine(db);
    const block = blockOfDay(routine, blockId, date);
    const id = await ensureBlockInstance(db, { blockId, date, start: block.start, end: block.end, title: block.title, kind: block.kind, theme: block.theme, timezone });
    const items = await loadItems(db, date, date, timezone);
    const specified = Boolean(focus) || checklist.length > 0 || childrenOf(items, blockId).length > 0;
    await updateBlockInstancePlan(db, id, { focus, checklist, specified });
    return { ok: true, message: "Plano do bloco salvo." };
  });
}

export interface BlockSuggestions {
  suggested: TaskView[];
  others: { task: TaskView; issues: string[] }[];
  freeMinutes: number;
}

export async function getBlockSuggestionsAction(input: { blockId: string; date: string }) {
  const parsed = z.object({ blockId: z.uuid(), date: z.string() }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Pedido inválido." };
  return runQuery(async ({ db, timezone }): Promise<BlockSuggestions> => {
    const [routine, prefs, tasks, projects, items] = await Promise.all([
      loadRoutine(db),
      loadPreferences(db),
      listTasks(db, ["na_fila"]),
      listProjects(db),
      loadItems(db, parsed.data.date, parsed.data.date, timezone),
    ]);
    const block = blockOfDay(routine, parsed.data.blockId, parsed.data.date);
    const occupied = childrenOf(items, block.id);
    const curve = prefs?.energyCurve ?? [];
    const views = toTaskViews([...tasks].sort(compareTasks), projects, routine.areas ?? []);
    const suggested: TaskView[] = [];
    const others: BlockSuggestions["others"] = [];
    for (const t of views) {
      const fit = checkTaskFit(t, block, curve, occupied);
      if (fit.ok) suggested.push(t);
      else others.push({ task: t, issues: fit.issues.map((i: FitIssue) => FIT_ISSUE_LABEL[i]) });
    }
    const used = occupied.reduce((s, i) => s + (Math.min(i.end, block.end) - Math.max(i.start, block.start)), 0);
    return { suggested, others, freeMinutes: Math.max(block.end - block.start - used, 0) };
  });
}

export interface AllocationOption {
  blockId: string;
  title: string;
  start: number;
  end: number;
  freeMinutes: number;
  issues: string[];
}

export async function getAllocationOptionsAction(input: { taskId: string; date: string }) {
  const parsed = z.object({ taskId: z.uuid(), date: z.string() }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Pedido inválido." };
  return runQuery(async ({ db, timezone }): Promise<AllocationOption[]> => {
    const [routine, prefs, tasks, items] = await Promise.all([
      loadRoutine(db),
      loadPreferences(db),
      listTasks(db),
      loadItems(db, parsed.data.date, parsed.data.date, timezone),
    ]);
    const task = tasks.find((t) => t.id === parsed.data.taskId);
    if (!task) throw new DbError("Tarefa não encontrada.");
    const day = projectDay(routine, parsed.data.date);
    return day.items
      .filter((i) => i.block.acceptsTasks)
      .map(({ block }) => {
        const occupied = childrenOf(items, block.id);
        const fit = checkTaskFit(task, block, prefs?.energyCurve ?? [], occupied);
        const used = occupied.reduce((s, i) => s + (Math.min(i.end, block.end) - Math.max(i.start, block.start)), 0);
        return {
          blockId: block.id,
          title: block.title,
          start: block.start,
          end: block.end,
          freeMinutes: Math.max(block.end - block.start - used, 0),
          issues: fit.issues.map((i) => FIT_ISSUE_LABEL[i]),
        };
      });
  });
}

/** Encaixa uma tarefa da fila num bloco da data. Incompatibilidades pedem confirmação. */
export async function allocateTaskAction(input: { taskId: string; blockId: string; date: string }, force = false): Promise<ActionResult> {
  const parsed = allocateInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  const { taskId, blockId, date } = parsed.data;
  return runAction(async ({ db, timezone }) => {
    const [routine, prefs, tasks, items] = await Promise.all([loadRoutine(db), loadPreferences(db), listTasks(db), loadItems(db, date, date, timezone)]);
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return { ok: false, error: "Tarefa não encontrada." };
    const block = blockOfDay(routine, blockId, date);
    const fit = checkTaskFit(task, block, prefs?.energyCurve ?? [], childrenOf(items, block.id));
    if (!fit.slot) return { ok: false, error: "Não cabe no tempo livre deste bloco. Escolha outro bloco ou libere espaço." };
    const warnings = fit.issues.filter((i) => i !== "tempo").map((i) => FIT_ISSUE_LABEL[i]);
    if (warnings.length && !force) return { ok: false, warnings };
    await allocateTask(db, { taskId, blockId, date, start: fit.slot.start, end: fit.slot.end, timezone });
    return { ok: true, message: `“${task.title}” encaixada em ${block.title} (${formatHHMM(fit.slot.start)}–${formatHHMM(fit.slot.end)}).` };
  });
}

/** Encaixe manual de tarefa de casa: no bloco Casa do dia (se houver tempo) ou num horário livre escolhido. */
export async function placeOccurrenceAction(
  input: { occurrenceId: string; date: string; start: string | null },
  force = false,
): Promise<ActionResult> {
  const parsed = z
    .object({ occurrenceId: z.uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: z.string().nullable() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  const { occurrenceId, date, start } = parsed.data;
  return runAction(async ({ db, timezone }) => {
    const [routine, activities, items, occRes] = await Promise.all([
      loadRoutine(db),
      loadRecurring(db),
      loadItems(db, date, date, timezone),
      db.from("recurring_occurrences").select("activity_id").eq("id", occurrenceId).maybeSingle(),
    ]);
    if (occRes.error || !occRes.data) return { ok: false, error: "Tarefa de casa não encontrada." };
    const activity = activities.find((a) => a.id === (occRes.data as { activity_id: string }).activity_id);
    const duration = activity?.durationMin ?? 15;
    const day = projectDay(routine, date);
    const casaId = casaAreaId(routine.areas ?? []);

    if (start === null) {
      for (const { block } of day.items.filter((i) => casaId !== null && i.block.areaId === casaId)) {
        const slot = firstSlot(block, childrenOf(items, block.id), duration);
        if (slot) {
          await placeOccurrence(db, { occurrenceId, blockId: block.id, date, start: slot.start, end: slot.end, timezone });
          return { ok: true, message: `Encaixada no bloco Casa (${formatHHMM(slot.start)}–${formatHHMM(slot.end)}).` };
        }
      }
      return { ok: false, error: "Não há tempo livre no bloco Casa desse dia. Escolha um horário." };
    }

    let startMin: number;
    try {
      startMin = parseHHMM(start);
    } catch {
      return { ok: false, error: "Horário inválido." };
    }
    const span = { start: startMin, end: Math.min(startMin + duration, 1440) };
    const container = day.items.find((i) => i.block.acceptsTasks && i.block.start <= span.start && span.end <= i.block.end)?.block ?? null;
    const clashes = [
      ...day.items
        .filter((i) => i.block.kind !== "referencia_visual" && i.block.id !== container?.id && intervalsOverlap(i.block, span))
        .map((i) => `${i.block.title} (${formatHHMM(i.block.start)}–${formatHHMM(i.block.end)})`),
      ...items
        .filter((i) => i.source !== "rotina" && i.status === "planejado" && intervalsOverlap(i, span))
        .map((i) => `${i.title} (${formatHHMM(i.start)}–${formatHHMM(i.end)})`),
    ];
    if (clashes.length && !force) return { ok: false, warnings: clashes.map((c) => `sobrepõe ${c}`) };
    await placeOccurrence(db, { occurrenceId, blockId: container?.id ?? null, date, start: span.start, end: span.end, timezone });
    return { ok: true, message: `Encaixada às ${formatHHMM(span.start)}.` };
  });
}

export async function unallocateAction(input: { itemId: string }): Promise<ActionResult> {
  const parsed = z.object({ itemId: z.uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await unallocateItem(db, parsed.data.itemId);
    return { ok: true, message: "Removido do dia." };
  });
}

export async function registerExecutionAction(input: { itemId: string; outcome: string; actualMin?: number | null }): Promise<ActionResult> {
  const parsed = executionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Registro inválido." };
  return runAction(async ({ db }) => {
    await registerExecution(db, parsed.data);
    return { ok: true, message: OUTCOME_MSG[parsed.data.outcome] };
  });
}

/** Registro de um bloco (hábito ou bloco produtivo) numa data. */
export async function markBlockAction(input: { blockId: string; date: string; outcome: string; actualMin?: number | null }): Promise<ActionResult> {
  const parsed = blockExecutionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Registro inválido." };
  const { blockId, date, outcome, actualMin } = parsed.data;
  return runAction(async ({ db, timezone }) => {
    const routine = await loadRoutine(db);
    const block = blockOfDay(routine, blockId, date);
    const id = await ensureBlockInstance(db, { blockId, date, start: block.start, end: block.end, title: block.title, kind: block.kind, theme: block.theme, timezone });
    await registerExecution(db, { itemId: id, outcome, actualMin, notes: null });
    return { ok: true, message: OUTCOME_MSG[outcome] };
  });
}
