/** Roda da vida (decisão 81): notas por área, plano do mês, tempo por área e mesclar áreas. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { ActivityInput, ScorePeriod } from "@/lib/scheduler/life-wheel";
import { addDays, localPartsOf, zonedInstant } from "@/lib/scheduler/time";
import { DbError, toDbError } from "./errors";

function parseRows<T extends z.ZodType>(schema: T, data: unknown, what: string): z.output<T>[] {
  const r = z.array(schema).safeParse(data ?? []);
  if (!r.success) throw new DbError(`${what}: resposta do banco em formato inesperado.`, r.error);
  return r.data;
}

// ---------- Notas ----------

export interface AreaScore {
  areaId: string;
  period: ScorePeriod;
  periodStart: string;
  score: number;
  note: string | null;
}

const scoreRow = z
  .object({
    area_id: z.uuid(),
    period: z.enum(["semana", "mes"]),
    period_start: z.string(),
    score: z.number().int().min(1).max(10),
    note: z.string().nullable(),
  })
  .transform((r): AreaScore => ({ areaId: r.area_id, period: r.period, periodStart: r.period_start, score: r.score, note: r.note }));

/** Notas de um tipo de período, com início entre `from` e `to`. */
export async function loadScores(db: SupabaseClient, period: ScorePeriod, from: string, to: string): Promise<AreaScore[]> {
  const { data, error } = await db
    .from("area_scores")
    .select("area_id, period, period_start, score, note")
    .eq("period", period)
    .gte("period_start", from)
    .lte("period_start", to)
    .order("period_start");
  if (error) throw toDbError("Carregar notas", error);
  return parseRows(scoreRow, data, "Carregar notas");
}

/** Grava (ou troca) a nota de uma área num período. `score: null` apaga. */
export async function saveScore(
  db: SupabaseClient,
  p: { areaId: string; period: ScorePeriod; periodStart: string; score: number | null; note: string | null },
): Promise<void> {
  if (p.score === null) {
    const { error } = await db.from("area_scores").delete().eq("area_id", p.areaId).eq("period", p.period).eq("period_start", p.periodStart);
    if (error) throw toDbError("Apagar nota", error);
    return;
  }
  const { error } = await db
    .from("area_scores")
    .upsert(
      { area_id: p.areaId, period: p.period, period_start: p.periodStart, score: p.score, note: p.note },
      { onConflict: "user_id,area_id,period,period_start" },
    );
  if (error) throw toDbError("Salvar nota", error);
}

// ---------- Plano do mês ----------

export interface MonthPlan {
  monthStart: string;
  focusAreaIds: string[];
  focusProjectIds: string[];
  note: string | null;
}

export async function loadMonthPlan(db: SupabaseClient, monthStart: string): Promise<MonthPlan | null> {
  const { data, error } = await db.from("month_plans").select("month_start, focus_area_ids, focus_project_ids, note").eq("month_start", monthStart).maybeSingle();
  if (error) throw toDbError("Carregar plano do mês", error);
  if (!data) return null;
  const r = z
    .object({ month_start: z.string(), focus_area_ids: z.array(z.uuid()), focus_project_ids: z.array(z.uuid()), note: z.string().nullable() })
    .parse(data);
  return { monthStart: r.month_start, focusAreaIds: r.focus_area_ids, focusProjectIds: r.focus_project_ids, note: r.note };
}

export async function saveMonthPlan(db: SupabaseClient, p: MonthPlan): Promise<void> {
  const { error } = await db
    .from("month_plans")
    .upsert(
      { month_start: p.monthStart, focus_area_ids: p.focusAreaIds, focus_project_ids: p.focusProjectIds, note: p.note },
      { onConflict: "user_id,month_start" },
    );
  if (error) throw toDbError("Salvar plano do mês", error);
}

// ---------- Tempo e feitos por área ----------

/**
 * O que foi feito entre `from` e `to` (datas locais, inclusive), com a área de
 * cada item já resolvida: tarefa → área da tarefa ou do projeto; casa/cuidado →
 * área da atividade (sem área fica `null`; quem chama decide, ex.: Casa e cuidado);
 * hábito → área do hábito.
 */
export async function loadActivity(db: SupabaseClient, from: string, to: string, timezone: string): Promise<ActivityInput> {
  const startIso = zonedInstant(from, 0, timezone).toISOString();
  const endIso = zonedInstant(addDays(to, 1), 0, timezone).toISOString();

  const [sessions, done, occ, checks, projects] = await Promise.all([
    db.from("task_sessions").select("task_id, minutes, started_at").not("ended_at", "is", null).gte("started_at", startIso).lt("started_at", endIso),
    db.from("tasks").select("id, area_id, project_id, completed_at").eq("status", "concluida").gte("completed_at", startIso).lt("completed_at", endIso),
    db
      .from("recurring_occurrences")
      .select("planned_date, done_at, recurring_activities(duration_min, area_id)")
      .eq("status", "concluida")
      .gte("planned_date", addDays(from, -7))
      .lte("planned_date", to),
    db.from("habit_checks").select("date, habits(area_id)").gte("date", from).lte("date", to),
    db.from("projects").select("id, area_id"),
  ]);
  for (const [r, what] of [
    [sessions, "sessões"],
    [done, "tarefas concluídas"],
    [occ, "casa"],
    [checks, "hábitos"],
    [projects, "projetos"],
  ] as const) {
    if (r.error) throw toDbError(`Carregar tempo por área (${what})`, r.error);
  }

  const projectArea = new Map(parseRows(z.object({ id: z.uuid(), area_id: z.uuid().nullable() }), projects.data, "Carregar projetos").map((p) => [p.id, p.area_id]));
  const taskRow = z.object({ id: z.uuid(), area_id: z.uuid().nullable(), project_id: z.uuid().nullable() });
  const taskArea = (t: z.output<typeof taskRow>) => t.area_id ?? (t.project_id ? (projectArea.get(t.project_id) ?? null) : null);

  const sess = parseRows(z.object({ task_id: z.uuid(), minutes: z.number().nullable(), started_at: z.string() }), sessions.data, "Carregar sessões");
  const day = (iso: string) => localPartsOf(iso, timezone).date;
  const sessionTaskIds = [...new Set(sess.map((s) => s.task_id))];
  let sessionTasks: z.output<typeof taskRow>[] = [];
  if (sessionTaskIds.length) {
    const r = await db.from("tasks").select("id, area_id, project_id").in("id", sessionTaskIds);
    if (r.error) throw toDbError("Carregar tempo por área (tarefas)", r.error);
    sessionTasks = parseRows(taskRow, r.data, "Carregar tarefas");
  }
  const areaOfTask = new Map(sessionTasks.map((t) => [t.id, taskArea(t)]));

  const one = <T extends z.ZodType>(s: T) => z.union([s, z.array(s).transform((a) => a[0] ?? null)]).nullable();
  const occRows = parseRows(
    z.object({ planned_date: z.string(), done_at: z.string().nullable(), recurring_activities: one(z.object({ duration_min: z.number(), area_id: z.uuid().nullable() })) }),
    occ.data,
    "Carregar casa",
  );
  const checkRows = parseRows(z.object({ date: z.string(), habits: one(z.object({ area_id: z.uuid().nullable() })) }), checks.data, "Carregar hábitos");

  return {
    sessions: sess.map((s) => ({ areaId: areaOfTask.get(s.task_id) ?? null, minutes: s.minutes ?? 0, date: day(s.started_at) })),
    tasksDone: parseRows(taskRow.extend({ completed_at: z.string() }), done.data, "Carregar tarefas concluídas").map((t) => ({ areaId: taskArea(t), date: day(t.completed_at) })),
    house: occRows
      .map((o) => ({ o, date: o.done_at ? day(o.done_at) : o.planned_date }))
      .filter(({ date }) => date >= from && date <= to)
      .map(({ o, date }) => ({ areaId: o.recurring_activities?.area_id ?? null, minutes: o.recurring_activities?.duration_min ?? 0, date })),
    habitChecks: checkRows.map((c) => ({ areaId: c.habits?.area_id ?? null, date: c.date })),
  };
}

// ---------- Áreas ----------

/** Junta a área de origem na de destino (função do banco) e devolve quantos itens mudaram. */
export async function mergeArea(db: SupabaseClient, originId: string, targetId: string): Promise<number> {
  const { data, error } = await db.rpc("mesclar_area", { p_origem: originId, p_destino: targetId });
  if (error) throw toDbError("Mesclar áreas", error);
  return z.number().int().parse(data);
}

export async function setAreaParent(db: SupabaseClient, id: string, parentId: string | null): Promise<void> {
  const { data, error } = await db.from("areas").update({ parent_id: parentId }).eq("id", id).select("id");
  if (error) throw toDbError("Salvar área-mãe", error);
  if (!data?.length) throw new DbError("Área não encontrada.");
}
