/** Fila de tarefas e projetos. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { MAX_STEPS } from "@/lib/scheduler/follow-up";
import { localPartsOf } from "@/lib/scheduler/time";
import type { Task, TaskStatus } from "@/lib/scheduler/types";
import { DbError, toDbError } from "./errors";
import { projectRowSchema, taskRowSchema, type Project, type stepInputSchema, type taskDetailsSchema, type taskInputSchema } from "./schemas";

/** Colunas da tarefa, com situação, planejamento e etapas (decisão 83). Usada também pelo plano do dia. */
export const TASK_COLUMNS =
  "id, title, notes, theme, area_id, project_id, priority, energy_level, estimated_min, deadline_at, divisibility, min_session_min, status, times_postponed, queued_at, planned_for, planned_time, plan_position, completed_at, follow_up_status, waiting_for, waiting_since, follow_up_on, blocked_reason, next_action, done_criteria, wait_days, start_on, task_sessions(minutes), task_steps(id, title, estimated_min, done, position), released_at, deps:task_dependencies!task_dependencies_tarefa_fk(depends_on:tasks!task_dependencies_depende_fk(id, title, status))";

function parse<T>(schema: z.ZodType<T>, rows: unknown, action: string): T[] {
  const r = z.array(schema).safeParse(rows ?? []);
  if (!r.success) throw new DbError(`${action}: resposta do banco em formato inesperado.`, r.error);
  return r.data;
}

export async function listTasks(db: SupabaseClient, statuses?: TaskStatus[]): Promise<Task[]> {
  let query = db.from("tasks").select(TASK_COLUMNS).order("queued_at", { ascending: true });
  if (statuses?.length) query = query.in("status", statuses);
  const { data, error } = await query;
  if (error) throw toDbError("Carregar tarefas", error);
  return parse(taskRowSchema, data, "Carregar tarefas");
}

export async function getTask(db: SupabaseClient, id: string): Promise<Task | null> {
  const { data, error } = await db.from("tasks").select(TASK_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw toDbError("Carregar tarefa", error);
  return data ? taskRowSchema.parse(data) : null;
}

export async function listProjects(db: SupabaseClient): Promise<Project[]> {
  const { data, error } = await db.from("projects").select("id, name, archived, status, goal, notes, area_id, color").order("name");
  if (error) throw toDbError("Carregar projetos", error);
  return parse(projectRowSchema, data, "Carregar projetos");
}

async function ensureProject(db: SupabaseClient, name: string, areaId: string | null): Promise<string> {
  const existing = await db.from("projects").select("id").eq("name", name).maybeSingle();
  if (existing.error) throw toDbError("Criar projeto", existing.error);
  if (existing.data) return z.object({ id: z.uuid() }).parse(existing.data).id;
  const { data, error } = await db.from("projects").insert({ name, area_id: areaId }).select("id").single();
  if (error) throw toDbError("Criar projeto", error);
  return z.object({ id: z.uuid() }).parse(data).id;
}

type ValidTaskInput = z.output<typeof taskInputSchema>;

export function deadlineToTimestamp(date: string | null): string | null {
  // Prazo é uma data: fim do dia em São Paulo (UTC−3).
  return date ? `${date}T23:59:00-03:00` : null;
}

export async function saveTask(db: SupabaseClient, input: ValidTaskInput): Promise<string> {
  const projectId = input.newProjectName ? await ensureProject(db, input.newProjectName, input.areaId) : input.projectId;
  const row = {
    title: input.title,
    notes: input.notes,
    area_id: input.areaId,
    project_id: projectId,
    priority: input.priority,
    energy_level: input.energyLevel,
    estimated_min: input.estimatedMin,
    deadline_at: deadlineToTimestamp(input.deadline),
    divisibility: input.divisibility,
    min_session_min: input.divisibility === "divisivel" ? input.minSessionMin : null,
    ...(input.details ? detailsRow(input.details) : {}),
  };
  let id: string;
  if (input.id) {
    const { data, error } = await db.from("tasks").update(row).eq("id", input.id).select("id");
    if (error) throw toDbError("Salvar tarefa", error);
    if (!data?.length) throw new DbError("Salvar tarefa: tarefa não encontrada.");
    id = input.id;
  } else {
    const { data, error } = await db.from("tasks").insert({ ...row, source: "manual" }).select("id").single();
    if (error) throw toDbError("Criar tarefa", error);
    id = z.object({ id: z.uuid() }).parse(data).id;
  }
  if (input.steps) await syncTaskSteps(db, id, input.steps);
  if (input.dependsOn) await syncTaskDeps(db, id, input.dependsOn);
  return id;
}

/** Dependências (Fase 2): apaga as que saíram e cria as novas. O banco recusa ciclos. */
async function syncTaskDeps(db: SupabaseClient, taskId: string, dependsOn: string[]) {
  const wanted = new Set(dependsOn.filter((d) => d !== taskId));
  const { data, error } = await db.from("task_dependencies").select("depends_on_id").eq("task_id", taskId);
  if (error) throw toDbError("Salvar dependências", error);
  const current = new Set(z.array(z.object({ depends_on_id: z.uuid() })).parse(data ?? []).map((r) => r.depends_on_id));
  const gone = [...current].filter((d) => !wanted.has(d));
  if (gone.length) {
    const { error: e } = await db.from("task_dependencies").delete().eq("task_id", taskId).in("depends_on_id", gone);
    if (e) throw toDbError("Salvar dependências", e);
  }
  const added = [...wanted].filter((d) => !current.has(d));
  if (added.length) {
    const { error: e } = await db.from("task_dependencies").insert(added.map((d) => ({ task_id: taskId, depends_on_id: d })));
    if (e) throw toDbError("Salvar dependências", e);
  }
}

/** Ela abriu a tarefa: o aviso "Liberada" some. */
export async function clearReleased(db: SupabaseClient, id: string) {
  const { error } = await db.from("tasks").update({ released_at: null }).eq("id", id).not("released_at", "is", null);
  if (error) throw toDbError("Atualizar tarefa", error);
}

type ValidDetails = z.output<typeof taskDetailsSchema>;
type StepRow = z.output<typeof stepInputSchema>;

/** Situação e planejamento (decisão 83). Fora de "aguardando", os dados da espera saem; fora de "bloqueada", o motivo. */
function detailsRow(d: ValidDetails) {
  const waiting = d.followUpStatus === "aguardando";
  return {
    follow_up_status: d.followUpStatus,
    waiting_for: waiting ? d.waitingFor : null,
    waiting_since: waiting ? (d.waitingSince ?? todayIso()) : null,
    follow_up_on: waiting ? d.followUpOn : null,
    blocked_reason: d.followUpStatus === "bloqueada" ? d.blockedReason : null,
    next_action: d.nextAction,
    done_criteria: d.doneCriteria,
    wait_days: d.waitDays,
    start_on: d.startOn,
  };
}

function todayIso(): string {
  return localPartsOf(new Date().toISOString()).date;
}

/** Troca a situação sem mexer no resto (ex.: "Recebi" ou "cobrar de novo" no Hoje). */
export async function setFollowUp(db: SupabaseClient, id: string, d: ValidDetails | { followUpStatus: ValidDetails["followUpStatus"]; followUpOn?: string | null }) {
  const full = "nextAction" in d;
  const waiting = d.followUpStatus === "aguardando";
  const row = full
    ? detailsRow(d)
    : waiting
      ? { follow_up_status: d.followUpStatus, ...(d.followUpOn !== undefined ? { follow_up_on: d.followUpOn } : {}) }
      : { follow_up_status: d.followUpStatus, waiting_for: null, waiting_since: null, follow_up_on: null, ...(d.followUpStatus === "bloqueada" ? {} : { blocked_reason: null }) };
  const { data, error } = await db.from("tasks").update(row).eq("id", id).select("id");
  if (error) throw toDbError("Atualizar situação", error);
  if (!data?.length) throw new DbError("Atualizar situação: tarefa não encontrada.");
}

/**
 * Deixa as etapas da tarefa iguais à lista do formulário: atualiza as que têm
 * id, cria as novas e apaga as que saíram. A ordem é a da lista.
 */
export async function syncTaskSteps(db: SupabaseClient, taskId: string, steps: readonly StepRow[]) {
  const current = await db.from("task_steps").select("id").eq("task_id", taskId);
  if (current.error) throw toDbError("Salvar etapas", current.error);
  const keep = new Set(steps.map((s) => s.id).filter((x): x is string => !!x));
  const gone = (current.data ?? []).map((r) => (r as { id: string }).id).filter((x) => !keep.has(x));
  if (gone.length) {
    const del = await db.from("task_steps").delete().in("id", gone);
    if (del.error) throw toDbError("Salvar etapas", del.error);
  }
  const rows = steps.map((s, i) => ({ title: s.title, estimated_min: s.estimatedMin ?? null, done: s.done ?? false, position: i }));
  const updates = steps.map((s, i) => [s.id, rows[i]!] as const).filter(([sid]) => !!sid);
  for (const [sid, r] of updates) {
    const up = await db.from("task_steps").update(r).eq("id", sid!).eq("task_id", taskId);
    if (up.error) throw toDbError("Salvar etapas", up.error);
  }
  const inserts = steps.map((s, i) => (s.id ? null : { ...rows[i]!, task_id: taskId })).filter((r) => r !== null);
  if (inserts.length) {
    const ins = await db.from("task_steps").insert(inserts);
    if (ins.error) throw toDbError("Salvar etapas", ins.error);
  }
}

/** Marca ou desmarca uma etapa sem abrir a tarefa. Devolve o progresso para a sugestão de concluir. */
export async function setStepDone(db: SupabaseClient, stepId: string, done: boolean): Promise<{ taskId: string; done: number; total: number }> {
  const { data, error } = await db.from("task_steps").update({ done }).eq("id", stepId).select("task_id").maybeSingle();
  if (error) throw toDbError("Marcar etapa", error);
  if (!data) throw new DbError("Etapa não encontrada.");
  const taskId = z.object({ task_id: z.uuid() }).parse(data).task_id;
  const all = await db.from("task_steps").select("done").eq("task_id", taskId);
  if (all.error) throw toDbError("Marcar etapa", all.error);
  const list = (all.data ?? []) as { done: boolean }[];
  return { taskId, done: list.filter((s) => s.done).length, total: list.length };
}

/** Acrescenta uma etapa no fim (Foco). */
export async function addStep(db: SupabaseClient, taskId: string, title: string, estimatedMin: number | null = null): Promise<string> {
  const existing = await db.from("task_steps").select("position").eq("task_id", taskId);
  if (existing.error) throw toDbError("Criar etapa", existing.error);
  const positions = ((existing.data ?? []) as { position: number }[]).map((r) => r.position);
  if (positions.length >= MAX_STEPS) throw new DbError(`Use no máximo ${MAX_STEPS} etapas.`);
  const position = positions.length ? Math.max(...positions) + 1 : 0;
  const { data, error } = await db.from("task_steps").insert({ task_id: taskId, title, estimated_min: estimatedMin, position }).select("id").single();
  if (error) throw toDbError("Criar etapa", error);
  return z.object({ id: z.uuid() }).parse(data).id;
}

export async function deleteStep(db: SupabaseClient, stepId: string) {
  const { data, error } = await db.from("task_steps").delete().eq("id", stepId).select("id");
  if (error) throw toDbError("Excluir etapa", error);
  if (!data?.length) throw new DbError("Etapa não encontrada.");
}

export async function setTaskStatus(db: SupabaseClient, id: string, status: "concluida" | "cancelada" | "na_fila") {
  const { data, error } = await db
    .from("tasks")
    .update({ status, completed_at: status === "concluida" ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (error) throw toDbError("Atualizar tarefa", error);
  if (!data?.length) throw new DbError("Atualizar tarefa: tarefa não encontrada.");
}

/** Coloca a tarefa num projeto ou tira dele (decisão 79). */
export async function setTaskProject(db: SupabaseClient, id: string, projectId: string | null) {
  const { data, error } = await db.from("tasks").update({ project_id: projectId }).eq("id", id).select("id");
  if (error) throw toDbError("Mover tarefa", error);
  if (!data?.length) throw new DbError("Mover tarefa: tarefa não encontrada.");
}

export async function deleteTask(db: SupabaseClient, id: string) {
  const { data, error } = await db.from("tasks").delete().eq("id", id).select("id");
  if (error) throw toDbError("Excluir tarefa", error);
  if (!data?.length) throw new DbError("Excluir tarefa: tarefa não encontrada.");
}
