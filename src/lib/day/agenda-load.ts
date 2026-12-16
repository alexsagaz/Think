/** Carrega a agenda de um intervalo de datas (decisão 80). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { listReminders } from "@/lib/db/capture";
import { loadAppointments, loadCapacitySettings, loadDayCapacity, loadPlannedTasks } from "@/lib/db/flex";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { groupByDate, type AgendaState, type AgendaTask } from "@/lib/scheduler/agenda";
import { compareTasks } from "@/lib/scheduler/fit";
import { isPullable, pausedText } from "@/lib/scheduler/follow-up";
import type { CapacitySettings } from "@/lib/scheduler/flex";
import { localPartsOf } from "@/lib/scheduler/time";
import type { Task } from "@/lib/scheduler/types";

function toAgendaTask(t: Task, projects: Map<string, string>, timezone: string): AgendaTask {
  return {
    id: t.id,
    title: t.title,
    estimatedMin: t.estimatedMin,
    doneMin: t.doneMin,
    plannedTime: t.plannedTime,
    done: t.status === "concluida",
    projectName: t.projectId ? (projects.get(t.projectId) ?? null) : null,
    deadline: t.deadlineAt ? localPartsOf(t.deadlineAt, timezone).date : null,
    paused: pausedText(t),
  };
}

/** Busca tudo numa rodada só (decisão 53). `dates` em ordem crescente. */
export async function loadAgenda(
  db: SupabaseClient,
  dates: readonly string[],
  timezone: string,
  today: string,
): Promise<{ state: AgendaState; settings: CapacitySettings }> {
  const from = dates[0]!;
  const to = dates[dates.length - 1]!;
  const [appointments, settings, levels, planned, open, projects, reminders] = await Promise.all([
    loadAppointments(db, from, to, timezone),
    loadCapacitySettings(db),
    loadDayCapacity(db, from, to),
    loadPlannedTasks(db, from, to),
    listTasks(db, ["na_fila", "agendada"]),
    listProjects(db),
    listReminders(db, { from, to }),
  ]);
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const apptBy = groupByDate(appointments, (a) => a.date);
  const taskBy = groupByDate(planned.planned, (t) => t.plannedFor);
  const remBy = groupByDate(reminders, (r) => r.remindOn);

  const days: AgendaState["days"] = {};
  for (const date of dates) {
    days[date] = {
      date,
      level: levels.get(date) ?? settings.defaultLevel,
      appointments: (apptBy.get(date) ?? []).map((a) => ({ id: a.id, title: a.title, start: a.start, end: a.end })),
      tasks: (taskBy.get(date) ?? []).map((t) => toAgendaTask(t, names, timezone)),
      reminders: (remBy.get(date) ?? []).map((r) => ({ id: r.id, title: r.title, time: r.remindAt, done: r.done })),
    };
  }

  // Fila: sem dia, ou com dia que já passou sem decisão.
  const queue = open
    .filter((t) => (t.plannedFor === null || t.plannedFor < today) && isPullable(t))
    .sort(compareTasks)
    .map((t) => toAgendaTask(t, names, timezone));

  return { state: { days, queue }, settings };
}
