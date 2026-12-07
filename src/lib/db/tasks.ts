/** Fila de tarefas e projetos. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Task, TaskStatus } from "@/lib/scheduler/types";
import { DbError, toDbError } from "./errors";
import { projectRowSchema, taskRowSchema, type Project, type taskInputSchema } from "./schemas";

const TASK_COLUMNS =
  "id, title, notes, theme, area_id, project_id, priority, energy_level, estimated_min, deadline_at, divisibility, min_session_min, status, times_postponed, queued_at, planned_for, planned_time, plan_position, completed_at, task_sessions(minutes)";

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

function deadlineToTimestamp(date: string | null): string | null {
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
  };
  if (input.id) {
    const { data, error } = await db.from("tasks").update(row).eq("id", input.id).select("id");
    if (error) throw toDbError("Salvar tarefa", error);
    if (!data?.length) throw new DbError("Salvar tarefa: tarefa não encontrada.");
    return input.id;
  }
  const { data, error } = await db.from("tasks").insert({ ...row, source: "manual" }).select("id").single();
  if (error) throw toDbError("Criar tarefa", error);
  return z.object({ id: z.uuid() }).parse(data).id;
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
