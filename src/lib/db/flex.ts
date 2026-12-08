/** Rotina por capacidade (decisão 70): capacidade, plano do dia, hábitos, casa e compromissos. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { CAPACITY_LEVELS, DEFAULT_CAPACITY, type CapacityLevel, type CapacitySettings, type Habit, type HouseKind } from "@/lib/scheduler/flex";
import { localPartsOf, zonedInstant } from "@/lib/scheduler/time";
import type { Task } from "@/lib/scheduler/types";
import { DbError, toDbError } from "./errors";
import { taskRowSchema } from "./schemas";

const TASK_COLUMNS =
  "id, title, notes, theme, area_id, project_id, priority, energy_level, estimated_min, deadline_at, divisibility, min_session_min, status, times_postponed, queued_at, planned_for, planned_time, plan_position, completed_at, task_sessions(minutes)";

const levelSchema = z.enum(CAPACITY_LEVELS);

function parseList<T>(schema: z.ZodType<T>, rows: unknown, action: string): T[] {
  const r = z.array(schema).safeParse(rows ?? []);
  if (!r.success) throw new DbError(`${action}: resposta do banco em formato inesperado.`, r.error);
  return r.data;
}

// ---------- Capacidade ----------

export async function loadCapacitySettings(db: SupabaseClient): Promise<CapacitySettings> {
  const { data, error } = await db
    .from("user_preferences")
    .select("capacity_light_min, capacity_normal_min, capacity_full_min, default_capacity")
    .maybeSingle();
  if (error) throw toDbError("Carregar capacidade", error);
  if (!data) return DEFAULT_CAPACITY;
  const r = z
    .object({ capacity_light_min: z.number(), capacity_normal_min: z.number(), capacity_full_min: z.number(), default_capacity: levelSchema })
    .parse(data);
  return { leveMin: r.capacity_light_min, normalMin: r.capacity_normal_min, cheioMin: r.capacity_full_min, defaultLevel: r.default_capacity };
}

export async function saveCapacitySettings(db: SupabaseClient, s: CapacitySettings): Promise<void> {
  const row = {
    capacity_light_min: s.leveMin,
    capacity_normal_min: s.normalMin,
    capacity_full_min: s.cheioMin,
    default_capacity: s.defaultLevel,
  };
  const updated = await db.from("user_preferences").update(row).not("user_id", "is", null).select("user_id");
  if (updated.error) throw toDbError("Salvar capacidade", updated.error);
  if (updated.data?.length) return;
  // Sem linha de preferências ainda: cria (user_id vem de auth.uid()).
  const { error } = await db.from("user_preferences").insert(row);
  if (error) throw toDbError("Salvar capacidade", error);
}

/** Nível escolhido por data (só as datas em que a usuária mudou o padrão). */
export async function loadDayCapacity(db: SupabaseClient, from: string, to: string): Promise<Map<string, CapacityLevel>> {
  const { data, error } = await db.from("day_capacity").select("date, level").gte("date", from).lte("date", to);
  if (error) throw toDbError("Carregar capacidade do dia", error);
  const rows = parseList(z.object({ date: z.string(), level: levelSchema }), data, "Carregar capacidade do dia");
  return new Map(rows.map((r) => [r.date, r.level]));
}

export async function setDayCapacity(db: SupabaseClient, date: string, level: CapacityLevel): Promise<void> {
  const { error } = await db.from("day_capacity").upsert({ date, level }, { onConflict: "user_id,date" });
  if (error) throw toDbError("Salvar capacidade do dia", error);
}

// ---------- Plano do dia ----------

/** Tarefas planejadas no intervalo (abertas e concluídas) e as que ficaram para trás sem decisão. */
export async function loadPlannedTasks(db: SupabaseClient, from: string, to: string): Promise<{ planned: Task[]; overdue: Task[] }> {
  const [inRange, late] = await Promise.all([
    db
      .from("tasks")
      .select(TASK_COLUMNS)
      .gte("planned_for", from)
      .lte("planned_for", to)
      .in("status", ["na_fila", "agendada", "concluida"])
      .order("plan_position")
      .order("queued_at"),
    db
      .from("tasks")
      .select(TASK_COLUMNS)
      .lt("planned_for", from)
      .in("status", ["na_fila", "agendada"])
      .order("planned_for")
      .limit(30),
  ]);
  if (inRange.error) throw toDbError("Carregar plano do dia", inRange.error);
  if (late.error) throw toDbError("Carregar pendências do plano", late.error);
  return { planned: parseList(taskRowSchema, inRange.data, "Carregar plano do dia"), overdue: parseList(taskRowSchema, late.data, "Carregar pendências do plano") };
}

export async function planTask(db: SupabaseClient, taskId: string, date: string | null, time: string | null): Promise<void> {
  let position = 0;
  if (date) {
    const last = await db.from("tasks").select("plan_position").eq("planned_for", date).order("plan_position", { ascending: false }).limit(1);
    if (last.error) throw toDbError("Planejar tarefa", last.error);
    position = ((last.data?.[0] as { plan_position?: number } | undefined)?.plan_position ?? 0) + 1;
  }
  const { data, error } = await db
    .from("tasks")
    .update({ planned_for: date, planned_time: date ? time : null, plan_position: position })
    .eq("id", taskId)
    .select("id");
  if (error) throw toDbError("Planejar tarefa", error);
  if (!data?.length) throw new DbError("Planejar tarefa: tarefa não encontrada.");
}

export async function createPlannedTask(
  db: SupabaseClient,
  p: { title: string; date: string; estimatedMin: number | null; areaId: string | null },
): Promise<string> {
  const { data, error } = await db
    .from("tasks")
    .insert({ title: p.title, estimated_min: p.estimatedMin, area_id: p.areaId, planned_for: p.date, plan_position: 999, source: "manual" })
    .select("id")
    .single();
  if (error) throw toDbError("Criar tarefa", error);
  return z.object({ id: z.uuid() }).parse(data).id;
}

// ---------- Hábitos ----------

const habitRowSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    target_per_week: z.number().int(),
    area_id: z.uuid().nullable(),
    active: z.boolean(),
    position: z.number().int(),
    preferred_time: z.string().nullable().optional(),
  })
  .transform(
    (r): Habit => ({
      id: r.id,
      title: r.title,
      targetPerWeek: r.target_per_week,
      areaId: r.area_id,
      active: r.active,
      position: r.position,
      preferredTime: r.preferred_time ? r.preferred_time.slice(0, 5) : null,
    }),
  );

export async function listHabits(db: SupabaseClient): Promise<Habit[]> {
  const { data, error } = await db.from("habits").select("id, title, target_per_week, area_id, active, position, preferred_time").order("position").order("created_at");
  if (error) throw toDbError("Carregar hábitos", error);
  return parseList(habitRowSchema, data, "Carregar hábitos");
}

export async function saveHabit(
  db: SupabaseClient,
  h: { id?: string; title: string; targetPerWeek: number; areaId: string | null; preferredTime: string | null },
): Promise<void> {
  const row = { title: h.title, target_per_week: h.targetPerWeek, area_id: h.areaId, preferred_time: h.preferredTime };
  const { error } = h.id ? await db.from("habits").update(row).eq("id", h.id) : await db.from("habits").insert({ ...row, position: 99 });
  if (error) throw toDbError("Salvar hábito", error);
}

export async function setHabitActive(db: SupabaseClient, id: string, active: boolean): Promise<void> {
  const { error } = await db.from("habits").update({ active }).eq("id", id);
  if (error) throw toDbError("Atualizar hábito", error);
}

export async function deleteHabit(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.from("habits").delete().eq("id", id);
  if (error) throw toDbError("Excluir hábito", error);
}

/** Marcações por hábito no intervalo: `habitId → datas`. */
export async function loadHabitChecks(db: SupabaseClient, from: string, to: string): Promise<Map<string, Set<string>>> {
  const { data, error } = await db.from("habit_checks").select("habit_id, date").gte("date", from).lte("date", to);
  if (error) throw toDbError("Carregar hábitos", error);
  const rows = parseList(z.object({ habit_id: z.uuid(), date: z.string() }), data, "Carregar hábitos");
  const map = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!map.has(r.habit_id)) map.set(r.habit_id, new Set());
    map.get(r.habit_id)!.add(r.date);
  }
  return map;
}

export async function setHabitCheck(db: SupabaseClient, habitId: string, date: string, done: boolean): Promise<void> {
  const { error } = done
    ? await db.from("habit_checks").upsert({ habit_id: habitId, date }, { onConflict: "habit_id,date", ignoreDuplicates: true })
    : await db.from("habit_checks").delete().eq("habit_id", habitId).eq("date", date);
  if (error) throw toDbError("Marcar hábito", error);
}

// ---------- Casa ----------

/** Marca uma tarefa de casa vencida em `dueDate` como feita, pulada ou de volta a pendente. */
export async function markHouse(
  db: SupabaseClient,
  p: { activityId: string; dueDate: string; status: "concluida" | "cancelada" | "pendente"; today: string },
): Promise<void> {
  const { error } = await db.from("recurring_occurrences").upsert(
    {
      activity_id: p.activityId,
      original_date: p.dueDate,
      planned_date: p.status === "pendente" ? p.dueDate : p.today,
      status: p.status,
      done_at: p.status === "concluida" ? new Date().toISOString() : null,
    },
    { onConflict: "activity_id,original_date" },
  );
  if (error) throw toDbError("Marcar tarefa de casa", error);
}

/**
 * Horário só deste dia para uma tarefa de casa ou cuidado (decisão 78).
 * Atualiza a ocorrência sem mexer na situação dela; se ainda não existe, cria pendente.
 */
export async function setHouseTime(db: SupabaseClient, p: { activityId: string; dueDate: string; time: string | null }): Promise<void> {
  const { data, error } = await db
    .from("recurring_occurrences")
    .update({ planned_time: p.time })
    .eq("activity_id", p.activityId)
    .eq("original_date", p.dueDate)
    .select("id");
  if (error) throw toDbError("Definir horário", error);
  if (data?.length || p.time === null) return;
  const ins = await db
    .from("recurring_occurrences")
    .insert({ activity_id: p.activityId, original_date: p.dueDate, planned_date: p.dueDate, status: "pendente", planned_time: p.time });
  if (ins.error) throw toDbError("Definir horário", ins.error);
}

// ---------- Compromissos ----------

export interface Appointment {
  id: string;
  date: string;
  start: number;
  end: number;
  title: string;
  notes: string | null;
}

export async function loadAppointments(db: SupabaseClient, from: string, to: string, timezone: string): Promise<Appointment[]> {
  const { data, error } = await db
    .from("scheduled_items")
    .select("id, date, start_at, end_at, title, notes")
    .eq("source", "compromisso")
    .neq("status", "cancelado")
    .gte("date", from)
    .lte("date", to)
    .order("start_at");
  if (error) throw toDbError("Carregar compromissos", error);
  const rows = parseList(
    z.object({ id: z.uuid(), date: z.string(), start_at: z.string(), end_at: z.string(), title: z.string(), notes: z.string().nullable() }),
    data,
    "Carregar compromissos",
  );
  return rows.map((r) => {
    const s = localPartsOf(r.start_at, timezone);
    const e = localPartsOf(r.end_at, timezone);
    return { id: r.id, date: r.date, start: s.minutes, end: e.date > s.date ? 1440 : e.minutes, title: r.title, notes: r.notes };
  });
}

export async function addAppointment(
  db: SupabaseClient,
  p: { title: string; date: string; start: number; end: number; notes: string | null; timezone: string },
): Promise<void> {
  const { error } = await db.from("scheduled_items").insert({
    date: p.date,
    start_at: zonedInstant(p.date, p.start, p.timezone).toISOString(),
    end_at: zonedInstant(p.date, p.end, p.timezone).toISOString(),
    source: "compromisso",
    kind: "ancora_fixa",
    title: p.title,
    notes: p.notes,
  });
  if (error) throw toDbError("Criar compromisso", error);
}

export async function deleteAppointment(db: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await db.from("scheduled_items").delete().eq("id", id).eq("source", "compromisso").select("id");
  if (error) throw toDbError("Excluir compromisso", error);
  if (!data?.length) throw new DbError("Compromisso não encontrado.");
}

// ---------- Casa (configuração) ----------

export async function saveRecurring(
  db: SupabaseClient,
  r: { id?: string; title: string; weekdays: number[]; durationMin: number; areaId: string | null; kind: HouseKind; preferredTime: string | null },
): Promise<void> {
  const row = {
    title: r.title,
    weekdays: r.weekdays,
    duration_min: r.durationMin,
    area_id: r.areaId,
    times_per_week: r.weekdays.length || null,
    theme: r.kind === "cuidado" ? "pessoal" : "casa",
    preferred_time: r.preferredTime,
  };
  const { error } = r.id
    ? await db.from("recurring_activities").update(row).eq("id", r.id)
    : await db.from("recurring_activities").insert({ ...row, kind: "remanejavel_semana" });
  if (error) throw toDbError("Salvar tarefa de casa", error);
}

export async function setRecurringActive(db: SupabaseClient, id: string, active: boolean): Promise<void> {
  const { error } = await db.from("recurring_activities").update({ active }).eq("id", id);
  if (error) throw toDbError("Atualizar tarefa de casa", error);
}
