/**
 * Dados da aba Execução (Pomodoro, decisão 54). Respostas validadas com zod;
 * o RLS garante o isolamento por usuária.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DbError, toDbError } from "./errors";

export const stepSchema = z.object({ text: z.string().trim().min(1).max(200), done: z.boolean() });
export const stepsSchema = z.array(stepSchema).max(12, "Use no máximo 12 subpassos.");
export type Step = z.infer<typeof stepSchema>;

const interruptionSchema = z.object({ at: z.string(), note: z.string() });
export type Interruption = z.infer<typeof interruptionSchema>;

export interface ExecTask {
  id: string;
  title: string;
  notes: string | null;
  projectId: string | null;
  areaId: string | null;
  status: "na_fila" | "agendada";
  priority: number;
  estimatedMin: number | null;
  deadlineAt: string | null;
  steps: Step[];
  sessionCount: number;
  doneMin: number;
  /** Plano do dia (decisão 70). */
  plannedFor: string | null;
  plannedTime: string | null;
}

export interface FocusSession {
  id: string;
  taskId: string;
  startedAt: string;
  endedAt: string | null;
  plannedMin: number | null;
  minutes: number;
  interruptions: Interruption[];
  notes: string | null;
}

export interface ProjectTaskStat {
  projectId: string;
  status: string;
  doneMin: number;
}

function parse<T>(schema: z.ZodType<T>, rows: unknown, action: string): T[] {
  const r = z.array(schema).safeParse(rows ?? []);
  if (!r.success) throw new DbError(`${action}: resposta do banco em formato inesperado.`, r.error);
  return r.data;
}

const sessionsEmbed = z.array(z.object({ minutes: z.number().int(), ended_at: z.string().nullable() })).optional();

const execTaskRow = z
  .object({
    id: z.uuid(),
    title: z.string(),
    notes: z.string().nullable(),
    project_id: z.uuid().nullable(),
    area_id: z.uuid().nullable(),
    status: z.enum(["na_fila", "agendada"]),
    priority: z.number().int(),
    estimated_min: z.number().int().nullable(),
    deadline_at: z.string().nullable(),
    steps: stepsSchema.catch([]),
    planned_for: z.string().nullable().optional(),
    planned_time: z.string().nullable().optional(),
    task_sessions: sessionsEmbed,
  })
  .transform(
    (r): ExecTask => {
      const closed = (r.task_sessions ?? []).filter((s) => s.ended_at !== null);
      return {
        id: r.id,
        title: r.title,
        notes: r.notes,
        projectId: r.project_id,
        areaId: r.area_id,
        status: r.status,
        priority: r.priority,
        estimatedMin: r.estimated_min,
        deadlineAt: r.deadline_at,
        steps: r.steps,
        sessionCount: closed.length,
        doneMin: closed.reduce((sum, s) => sum + s.minutes, 0),
        plannedFor: r.planned_for ?? null,
        plannedTime: r.planned_time ? r.planned_time.slice(0, 5) : null,
      };
    },
  );

const sessionRow = z
  .object({
    id: z.uuid(),
    task_id: z.uuid(),
    started_at: z.string(),
    ended_at: z.string().nullable(),
    planned_min: z.number().int().nullable(),
    minutes: z.number().int(),
    interruptions: z.array(interruptionSchema).catch([]),
    notes: z.string().nullable(),
  })
  .transform(
    (r): FocusSession => ({
      id: r.id,
      taskId: r.task_id,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      plannedMin: r.planned_min,
      minutes: r.minutes,
      interruptions: r.interruptions,
      notes: r.notes,
    }),
  );

const SESSION_COLUMNS = "id, task_id, started_at, ended_at, planned_min, minutes, interruptions, notes";

/** Tarefas que podem receber foco (na fila ou encaixadas), com subpassos e sessões. */
export async function listExecTasks(db: SupabaseClient): Promise<ExecTask[]> {
  const { data, error } = await db
    .from("tasks")
    .select("id, title, notes, project_id, area_id, status, priority, estimated_min, deadline_at, steps, planned_for, planned_time, task_sessions(minutes, ended_at)")
    .in("status", ["na_fila", "agendada"])
    .order("queued_at", { ascending: true });
  if (error) throw toDbError("Carregar tarefas", error);
  return parse(execTaskRow, data, "Carregar tarefas");
}

/** Situação de cada tarefa com projeto, para calcular o progresso dos projetos. */
export async function listProjectTaskStats(db: SupabaseClient): Promise<ProjectTaskStat[]> {
  const { data, error } = await db.from("tasks").select("project_id, status, task_sessions(minutes)").not("project_id", "is", null);
  if (error) throw toDbError("Carregar progresso dos projetos", error);
  return parse(
    z
      .object({ project_id: z.uuid(), status: z.string(), task_sessions: z.array(z.object({ minutes: z.number().int() })).optional() })
      .transform((r) => ({ projectId: r.project_id, status: r.status, doneMin: (r.task_sessions ?? []).reduce((s, x) => s + x.minutes, 0) })),
    data,
    "Carregar progresso dos projetos",
  );
}

/** Sessão em andamento (no máximo uma) ou `null`. */
export async function loadOpenSession(db: SupabaseClient): Promise<FocusSession | null> {
  const { data, error } = await db.from("task_sessions").select(SESSION_COLUMNS).is("ended_at", null).maybeSingle();
  if (error) throw toDbError("Carregar sessão", error);
  return data ? sessionRow.parse(data) : null;
}

/** Sessões encerradas desde `sinceIso` (ex.: início do dia em São Paulo). */
export async function listSessionsSince(db: SupabaseClient, sinceIso: string): Promise<FocusSession[]> {
  const { data, error } = await db
    .from("task_sessions")
    .select(SESSION_COLUMNS)
    .gte("started_at", sinceIso)
    .eq("kind", "foco")
    .not("ended_at", "is", null)
    .order("started_at", { ascending: false });
  if (error) throw toDbError("Carregar sessões", error);
  return parse(sessionRow, data, "Carregar sessões");
}

export async function startFocusSession(db: SupabaseClient, taskId: string, plannedMin: number): Promise<string> {
  const { data, error } = await db.rpc("iniciar_sessao_foco", { p_task_id: taskId, p_planned_min: plannedMin });
  if (error) throw toDbError("Iniciar foco", error);
  return z.uuid().parse(data);
}

export async function addInterruption(db: SupabaseClient, sessionId: string, note: string): Promise<void> {
  const { error } = await db.rpc("registrar_interrupcao", { p_session_id: sessionId, p_note: note });
  if (error) throw toDbError("Registrar interrupção", error);
}

export async function finishFocusSession(db: SupabaseClient, sessionId: string, notes: string | null, conclude: boolean): Promise<number> {
  const { data, error } = await db.rpc("registrar_sessao_foco", { p_session_id: sessionId, p_notes: notes, p_concluir: conclude });
  if (error) throw toDbError("Encerrar foco", error);
  return z.number().int().parse(data);
}

/** Descarta uma sessão iniciada por engano (só enquanto ainda está aberta). */
export async function discardFocusSession(db: SupabaseClient, sessionId: string): Promise<void> {
  const { data, error } = await db.from("task_sessions").delete().eq("id", sessionId).is("ended_at", null).select("id");
  if (error) throw toDbError("Descartar sessão", error);
  if (!data?.length) throw new DbError("Sessão não encontrada ou já encerrada.");
}

export async function saveTaskSteps(db: SupabaseClient, taskId: string, steps: Step[]): Promise<void> {
  const { data, error } = await db.from("tasks").update({ steps }).eq("id", taskId).select("id");
  if (error) throw toDbError("Salvar subpassos", error);
  if (!data?.length) throw new DbError("Tarefa não encontrada.");
}

// ---------- Bloco livre (decisão 77) ----------

export const MAX_BLOCK_TASKS = 10;

export interface FreeBlock {
  id: string;
  startedAt: string;
  endedAt: string | null;
  minutes: number;
  taskIds: string[];
  doneIds: string[];
  notes: string | null;
}

const blockRow = z
  .object({
    id: z.uuid(),
    started_at: z.string(),
    ended_at: z.string().nullable(),
    minutes: z.number().int(),
    task_ids: z.array(z.uuid()),
    done_ids: z.array(z.uuid()),
    notes: z.string().nullable(),
  })
  .transform(
    (r): FreeBlock => ({
      id: r.id,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      minutes: r.minutes,
      taskIds: r.task_ids,
      doneIds: r.done_ids,
      notes: r.notes,
    }),
  );

const BLOCK_COLUMNS = "id, started_at, ended_at, minutes, task_ids, done_ids, notes";

/** Bloco livre em andamento (no máximo um) ou `null`. */
export async function loadOpenBlock(db: SupabaseClient): Promise<FreeBlock | null> {
  const { data, error } = await db.from("free_blocks").select(BLOCK_COLUMNS).is("ended_at", null).maybeSingle();
  if (error) throw toDbError("Carregar bloco livre", error);
  return data ? blockRow.parse(data) : null;
}

/** Blocos livres encerrados desde `sinceIso`. */
export async function listBlocksSince(db: SupabaseClient, sinceIso: string): Promise<FreeBlock[]> {
  const { data, error } = await db
    .from("free_blocks")
    .select(BLOCK_COLUMNS)
    .gte("started_at", sinceIso)
    .not("ended_at", "is", null)
    .order("started_at", { ascending: false });
  if (error) throw toDbError("Carregar blocos livres", error);
  return parse(blockRow, data, "Carregar blocos livres");
}

/** Títulos de tarefas em qualquer situação (o bloco mostra também as já concluídas). */
export async function loadTaskTitles(db: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await db.from("tasks").select("id, title").in("id", ids);
  if (error) throw toDbError("Carregar tarefas do bloco", error);
  return new Map(parse(z.object({ id: z.uuid(), title: z.string() }), data, "Carregar tarefas do bloco").map((t) => [t.id, t.title]));
}

export async function startFreeBlock(db: SupabaseClient, taskIds: string[]): Promise<string> {
  const { data, error } = await db.rpc("iniciar_bloco_livre", { p_task_ids: taskIds });
  if (error) throw toDbError("Começar bloco livre", error);
  return z.uuid().parse(data);
}

/** Marca quais tarefas do bloco já foram feitas (vale ao encerrar). */
export async function setBlockDone(db: SupabaseClient, blockId: string, doneIds: string[]): Promise<void> {
  const { data, error } = await db.from("free_blocks").update({ done_ids: doneIds }).eq("id", blockId).is("ended_at", null).select("id");
  if (error) throw toDbError("Marcar tarefa do bloco", error);
  if (!data?.length) throw new DbError("Bloco não encontrado ou já encerrado.");
}

export async function finishFreeBlock(db: SupabaseClient, blockId: string, notes: string | null): Promise<number> {
  const { data, error } = await db.rpc("encerrar_bloco_livre", { p_block_id: blockId, p_notes: notes });
  if (error) throw toDbError("Encerrar bloco livre", error);
  return z.number().int().parse(data);
}

/** Descarta um bloco começado por engano (só enquanto está aberto). */
export async function discardFreeBlock(db: SupabaseClient, blockId: string): Promise<void> {
  const { data, error } = await db.from("free_blocks").delete().eq("id", blockId).is("ended_at", null).select("id");
  if (error) throw toDbError("Descartar bloco", error);
  if (!data?.length) throw new DbError("Bloco não encontrado ou já encerrado.");
}
