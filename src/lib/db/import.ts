/**
 * Importação por JSON (decisão 83, Fase 3): lê o que existe na conta e grava
 * a prévia já calculada pelas regras puras de `src/lib/import/plan.ts`.
 *
 * A gravação é feita em passos (projetos, tarefas, etapas, dependências). Se
 * algo falhar no meio, importar de novo completa sem duplicar: tudo é achado
 * pela chave.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { ExistingState, ImportPlan, TaskRef } from "@/lib/import/plan";
import { FOLLOW_UP_STATUSES } from "@/lib/scheduler/follow-up";
import { DbError, toDbError } from "./errors";
import { deadlineToTimestamp } from "./tasks";

const areaRow = z.object({ id: z.uuid(), name: z.string() });
const projectRow = z.object({
  id: z.uuid(),
  name: z.string(),
  import_key: z.string().nullable(),
  area_id: z.uuid().nullable(),
  status: z.enum(["ideia", "ativo", "pausado", "concluido"]),
  goal: z.string().nullable(),
  notes: z.string().nullable(),
});
const taskRow = z.object({
  id: z.uuid(),
  title: z.string(),
  import_key: z.string().nullable(),
  status: z.string(),
  project_id: z.uuid().nullable(),
  area_id: z.uuid().nullable(),
  priority: z.number().int(),
  energy_level: z.number().int().nullable(),
  estimated_min: z.number().int().nullable(),
  wait_days: z.number().int().nullable(),
  start_on: z.string().nullable(),
  deadline_at: z.string().nullable(),
  divisibility: z.enum(["divisivel", "nao_divisivel"]),
  follow_up_status: z.enum(FOLLOW_UP_STATUSES),
  waiting_for: z.string().nullable(),
  waiting_since: z.string().nullable(),
  follow_up_on: z.string().nullable(),
  blocked_reason: z.string().nullable(),
  next_action: z.string().nullable(),
  done_criteria: z.string().nullable(),
  notes: z.string().nullable(),
  task_steps: z.array(z.object({ id: z.uuid(), title: z.string(), estimated_min: z.number().int().nullable(), position: z.number().int() })),
  deps: z.array(z.object({ depends_on_id: z.uuid() })),
});

const TASK_SELECT =
  "id, title, import_key, status, project_id, area_id, priority, energy_level, estimated_min, wait_days, start_on, deadline_at, divisibility, follow_up_status, waiting_for, waiting_since, follow_up_on, blocked_reason, next_action, done_criteria, notes, task_steps(id, title, estimated_min, position), deps:task_dependencies!task_dependencies_tarefa_fk(depends_on_id)";

/** Tudo o que a prévia precisa: áreas, projetos e tarefas (com etapas e dependências). */
export async function loadImportState(db: SupabaseClient): Promise<ExistingState & { stepCount: Map<string, number> }> {
  const [areas, projects, tasks] = await Promise.all([
    db.from("areas").select("id, name"),
    db.from("projects").select("id, name, import_key, area_id, status, goal, notes"),
    db.from("tasks").select(TASK_SELECT),
  ]);
  if (areas.error) throw toDbError("Carregar áreas", areas.error);
  if (projects.error) throw toDbError("Carregar projetos", projects.error);
  if (tasks.error) throw toDbError("Carregar tarefas", tasks.error);
  const parse = <T>(schema: z.ZodType<T>, rows: unknown, what: string): T[] => {
    const r = z.array(schema).safeParse(rows ?? []);
    if (!r.success) throw new DbError(`Carregar ${what}: resposta do banco em formato inesperado.`, r.error);
    return r.data;
  };
  const taskRows = parse(taskRow, tasks.data, "tarefas");
  return {
    areas: parse(areaRow, areas.data, "áreas"),
    projects: parse(projectRow, projects.data, "projetos").map((p) => ({ id: p.id, name: p.name, key: p.import_key, areaId: p.area_id, status: p.status, goal: p.goal, notes: p.notes })),
    tasks: taskRows.map((t) => ({
      id: t.id,
      title: t.title,
      key: t.import_key,
      status: t.status,
      projectId: t.project_id,
      areaId: t.area_id,
      priority: t.priority,
      energyLevel: t.energy_level,
      estimatedMin: t.estimated_min,
      waitDays: t.wait_days,
      startOn: t.start_on,
      deadlineAt: t.deadline_at,
      divisibility: t.divisibility,
      followUpStatus: t.follow_up_status,
      waitingFor: t.waiting_for,
      waitingSince: t.waiting_since,
      followUpOn: t.follow_up_on,
      blockedReason: t.blocked_reason,
      nextAction: t.next_action,
      doneCriteria: t.done_criteria,
      notes: t.notes,
      steps: t.task_steps.map((s) => ({ id: s.id, title: s.title, estimatedMin: s.estimated_min })),
      dependsOn: t.deps.map((d) => d.depends_on_id),
    })),
    stepCount: new Map(taskRows.map((t) => [t.id, t.task_steps.reduce((m, s) => Math.max(m, s.position + 1), 0)])),
  };
}

/** Linha da tarefa no formato do banco (o prazo vira fim do dia em São Paulo). */
function taskDbRow(row: Record<string, unknown>): Record<string, unknown> {
  const { deadline, ...rest } = row;
  return deadline === undefined ? rest : { ...rest, deadline_at: deadlineToTimestamp((deadline as string | null) ?? null) };
}

const idOf = z.object({ id: z.uuid() });

/** Grava a prévia. Só deve ser chamada com uma prévia sem erros. */
export async function applyImport(db: SupabaseClient, plan: ImportPlan, stepCount: Map<string, number>): Promise<void> {
  if (plan.errors.length) throw new DbError("A importação tem erros; nada foi gravado.");

  // 1. Projetos
  const projectId = new Map<string, string>();
  for (const p of plan.projects) {
    if (p.id) {
      projectId.set(p.key, p.id);
      if (Object.keys(p.row).length) {
        const { error } = await db.from("projects").update(p.row).eq("id", p.id);
        if (error) throw toDbError(`Importar projeto ${p.key}`, error);
      }
    } else {
      const { data, error } = await db.from("projects").insert(p.row).select("id").single();
      if (error) throw toDbError(`Importar projeto ${p.key}`, error);
      projectId.set(p.key, idOf.parse(data).id);
    }
  }
  const resolveProject = (ref: ImportPlan["tasks"][number]["project"]) =>
    ref === undefined ? undefined : ref === null ? null : "id" in ref ? ref.id : (projectId.get(ref.key) ?? null);

  // 2. Tarefas (nunca mexe em plano do dia, horário ou status de planejamento)
  const taskId = new Map<string, string>();
  for (const t of plan.tasks) {
    const project = resolveProject(t.project);
    const row = { ...taskDbRow(t.row), ...(project !== undefined ? { project_id: project } : {}), ...(t.linked ? { import_key: t.key } : {}) };
    if (t.id) {
      taskId.set(t.key, t.id);
      if (Object.keys(row).length) {
        const { error } = await db.from("tasks").update(row).eq("id", t.id);
        if (error) throw toDbError(`Importar tarefa ${t.key}`, error);
      }
    } else {
      const { data, error } = await db.from("tasks").insert({ ...row, source: "manual" }).select("id").single();
      if (error) throw toDbError(`Importar tarefa ${t.key}`, error);
      taskId.set(t.key, idOf.parse(data).id);
    }
  }

  // 3. Etapas: só acrescenta, ou atualiza a duração de uma com o mesmo título.
  const newSteps = plan.tasks.flatMap((t) => {
    const id = taskId.get(t.key)!;
    const start = t.id ? (stepCount.get(t.id) ?? 0) : 0;
    return t.stepsToAdd.map((s, i) => ({ task_id: id, title: s.title, estimated_min: s.estimatedMin, position: start + i }));
  });
  if (newSteps.length) {
    const { error } = await db.from("task_steps").insert(newSteps);
    if (error) throw toDbError("Importar etapas", error);
  }
  for (const s of plan.tasks.flatMap((t) => t.stepsToUpdate)) {
    const { error } = await db.from("task_steps").update({ estimated_min: s.estimatedMin }).eq("id", s.id);
    if (error) throw toDbError("Importar etapas", error);
  }

  // 4. Dependências: só acrescenta (as repetidas são ignoradas).
  const ref = (r: TaskRef) => ("id" in r ? r.id : taskId.get(r.key)!);
  const deps = plan.tasks.flatMap((t) => t.depsToAdd.map((d) => ({ task_id: taskId.get(t.key)!, depends_on_id: ref(d) })));
  if (deps.length) {
    const { error } = await db.from("task_dependencies").upsert(deps, { onConflict: "task_id,depends_on_id", ignoreDuplicates: true });
    if (error) throw toDbError("Importar dependências", error);
  }
}
