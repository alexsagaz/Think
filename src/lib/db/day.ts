/** Camada por data: itens, ocorrências, plano dos blocos e execução. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { localPartsOf, zonedInstant } from "@/lib/scheduler/time";
import type { ChecklistStep, DayItem, Occurrence, Outcome } from "@/lib/scheduler/types";
import { DbError, toDbError } from "./errors";
import { checklistSchema, itemRowSchema, occurrenceRowSchema } from "./schemas";

const ITEM_COLUMNS =
  "id, date, start_at, end_at, source, routine_block_id, task_id, occurrence_id, title, theme, status, focus, checklist";

function toDayItem(row: z.output<typeof itemRowSchema>, timezone: string): DayItem {
  const start = localPartsOf(row.start_at, timezone);
  const end = localPartsOf(row.end_at, timezone);
  const checklist = checklistSchema.safeParse(row.checklist);
  return {
    id: row.id,
    date: row.date,
    start: start.minutes,
    end: end.date > start.date ? 1440 : end.minutes,
    source: row.source,
    blockId: row.routine_block_id,
    taskId: row.task_id,
    occurrenceId: row.occurrence_id,
    title: row.title,
    theme: row.theme,
    status: row.status,
    focus: row.focus,
    checklist: checklist.success ? (checklist.data as ChecklistStep[]) : [],
  };
}

function parseItems(data: unknown, timezone: string): DayItem[] {
  const r = z.array(itemRowSchema).safeParse(data ?? []);
  if (!r.success) throw new DbError("Carregar agenda: formato inesperado.", r.error);
  return r.data.map((row) => toDayItem(row, timezone));
}

export async function loadItems(db: SupabaseClient, from: string, to: string, timezone: string): Promise<DayItem[]> {
  const { data, error } = await db
    .from("scheduled_items")
    .select(ITEM_COLUMNS)
    .gte("date", from)
    .lte("date", to)
    .order("start_at");
  if (error) throw toDbError("Carregar agenda", error);
  return parseItems(data, timezone);
}

/** Itens de dias anteriores ainda sem registro (últimos 14 dias). */
export async function loadPendingPast(db: SupabaseClient, today: string, from: string, timezone: string): Promise<DayItem[]> {
  const { data, error } = await db
    .from("scheduled_items")
    .select(ITEM_COLUMNS)
    .lt("date", today)
    .gte("date", from)
    .eq("status", "planejado")
    .in("source", ["tarefa", "recorrencia"])
    .order("start_at");
  if (error) throw toDbError("Carregar pendências", error);
  return parseItems(data, timezone);
}

export async function loadOccurrences(db: SupabaseClient, from: string, to: string): Promise<Occurrence[]> {
  const { data, error } = await db
    .from("recurring_occurrences")
    .select("id, activity_id, original_date, planned_date, status, planned_time")
    .gte("planned_date", from)
    .lte("planned_date", to)
    .order("planned_date");
  if (error) throw toDbError("Carregar tarefas de casa", error);
  const r = z.array(occurrenceRowSchema).safeParse(data ?? []);
  if (!r.success) throw new DbError("Carregar tarefas de casa: formato inesperado.", r.error);
  return r.data;
}

/** Garante a instância do bloco na data e devolve o id. */
export async function ensureBlockInstance(
  db: SupabaseClient,
  params: { blockId: string; date: string; start: number; end: number; title: string; kind: string; theme: string | null; timezone: string },
): Promise<string> {
  const found = await db
    .from("scheduled_items")
    .select("id")
    .eq("source", "rotina")
    .eq("routine_block_id", params.blockId)
    .eq("date", params.date)
    .maybeSingle();
  if (found.error) throw toDbError("Abrir bloco do dia", found.error);
  if (found.data) return z.object({ id: z.uuid() }).parse(found.data).id;
  const { data, error } = await db
    .from("scheduled_items")
    .insert({
      date: params.date,
      start_at: zonedInstant(params.date, params.start, params.timezone).toISOString(),
      end_at: zonedInstant(params.date, params.end, params.timezone).toISOString(),
      source: "rotina",
      routine_block_id: params.blockId,
      title: params.title,
      kind: params.kind,
      theme: params.theme,
    })
    .select("id")
    .single();
  if (error) throw toDbError("Abrir bloco do dia", error);
  return z.object({ id: z.uuid() }).parse(data).id;
}

export async function updateBlockInstancePlan(
  db: SupabaseClient,
  id: string,
  plan: { focus: string | null; checklist: ChecklistStep[]; specified: boolean },
): Promise<void> {
  const { error } = await db
    .from("scheduled_items")
    .update({ focus: plan.focus, checklist: plan.checklist, spec_status: plan.specified ? "especificado" : "vago" })
    .eq("id", id);
  if (error) throw toDbError("Salvar plano do bloco", error);
}

export async function allocateTask(
  db: SupabaseClient,
  p: { taskId: string; blockId: string | null; date: string; start: number; end: number; timezone: string },
): Promise<string> {
  const { data, error } = await db.rpc("encaixar_tarefa", {
    p_task_id: p.taskId,
    p_block_id: p.blockId,
    p_date: p.date,
    p_start: zonedInstant(p.date, p.start, p.timezone).toISOString(),
    p_end: zonedInstant(p.date, p.end, p.timezone).toISOString(),
  });
  if (error) throw toDbError("Encaixar tarefa", error);
  return z.uuid().parse(data);
}

export async function placeOccurrence(
  db: SupabaseClient,
  p: { occurrenceId: string; blockId: string | null; date: string; start: number; end: number; timezone: string },
): Promise<string> {
  const { data, error } = await db.rpc("encaixar_ocorrencia", {
    p_occurrence_id: p.occurrenceId,
    p_block_id: p.blockId,
    p_date: p.date,
    p_start: zonedInstant(p.date, p.start, p.timezone).toISOString(),
    p_end: zonedInstant(p.date, p.end, p.timezone).toISOString(),
  });
  if (error) throw toDbError("Encaixar tarefa de casa", error);
  return z.uuid().parse(data);
}

export async function unallocateItem(db: SupabaseClient, itemId: string): Promise<void> {
  const { error } = await db.rpc("desencaixar_item", { p_item_id: itemId });
  if (error) throw toDbError("Remover do dia", error);
}

export async function registerExecution(
  db: SupabaseClient,
  p: { itemId: string; outcome: Outcome; actualMin: number | null; notes: string | null },
): Promise<void> {
  const { error } = await db.rpc("registrar_execucao", {
    p_item_id: p.itemId,
    p_outcome: p.outcome,
    p_actual_min: p.actualMin,
    p_notes: p.notes,
  });
  if (error) throw toDbError("Registrar", error);
}

/**
 * Devolve para a fila as tarefas cujos encaixes ficaram todos no passado.
 * Roda no máximo uma vez por dia (trava em `user_preferences`, decisão 53).
 */
export async function dailyMaintenance(db: SupabaseClient, today: string): Promise<void> {
  const { error } = await db.rpc("manutencao_diaria", { p_today: today });
  if (error) throw toDbError("Atualizar fila", error);
}
