/**
 * Agenda (decisão 80): estado de vários dias (compromissos, tarefas, lembretes e
 * nível) e as mudanças otimistas do painel do dia. Regras puras, sem banco.
 */
import type { CapacityLevel } from "./flex";

export interface AgendaTask {
  id: string;
  title: string;
  estimatedMin: number | null;
  doneMin: number;
  plannedTime: string | null;
  done: boolean;
  projectName: string | null;
  deadline: string | null;
  /** Aguardando ou bloqueada (decisão 83): fora da capacidade. */
  paused?: string | null;
}

export interface AgendaAppointment {
  id: string;
  title: string;
  /** Minutos desde 00:00. */
  start: number;
  end: number;
}

export interface AgendaReminder {
  id: string;
  title: string;
  time: string | null;
  done: boolean;
}

export interface AgendaDay {
  date: string;
  level: CapacityLevel;
  tasks: AgendaTask[];
  appointments: AgendaAppointment[];
  reminders: AgendaReminder[];
}

export interface AgendaState {
  days: Record<string, AgendaDay>;
  /** Tarefas abertas sem dia (ou com dia que já passou), para puxar para um dia. */
  queue: AgendaTask[];
}

export type AgendaPatch =
  | { type: "level"; date: string; level: CapacityLevel }
  | { type: "move"; id: string; to: string | null }
  | { type: "done"; id: string; done: boolean }
  | { type: "add-task"; date: string; task: AgendaTask }
  | { type: "add-appointment"; date: string; appointment: AgendaAppointment }
  | { type: "remove-appointment"; id: string }
  | { type: "reminder"; id: string; done: boolean };

const byTime = (a: AgendaAppointment, b: AgendaAppointment) => a.start - b.start || a.title.localeCompare(b.title, "pt-BR");

function mapDays(s: AgendaState, fn: (d: AgendaDay) => AgendaDay): AgendaState {
  return { ...s, days: Object.fromEntries(Object.entries(s.days).map(([k, d]) => [k, fn(d)])) };
}

function findTask(s: AgendaState, id: string): AgendaTask | undefined {
  return s.queue.find((t) => t.id === id) ?? Object.values(s.days).flatMap((d) => d.tasks).find((t) => t.id === id);
}

export function agendaReduce(s: AgendaState, p: AgendaPatch): AgendaState {
  switch (p.type) {
    case "level": {
      const day = s.days[p.date];
      return day ? { ...s, days: { ...s.days, [p.date]: { ...day, level: p.level } } } : s;
    }
    case "move": {
      const task = findTask(s, p.id);
      if (!task) return s;
      const moved = { ...task, plannedTime: null };
      const cleared = mapDays({ ...s, queue: s.queue.filter((t) => t.id !== p.id) }, (d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== p.id) }));
      if (p.to === null) return { ...cleared, queue: [moved, ...cleared.queue] };
      const target = cleared.days[p.to];
      // Dia fora da tela: a tarefa só some da origem.
      return target ? { ...cleared, days: { ...cleared.days, [p.to]: { ...target, tasks: [...target.tasks, moved] } } } : cleared;
    }
    case "done":
      return mapDays(s, (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === p.id ? { ...t, done: p.done } : t)) }));
    case "add-task": {
      const day = s.days[p.date];
      return day ? { ...s, days: { ...s.days, [p.date]: { ...day, tasks: [...day.tasks, p.task] } } } : s;
    }
    case "add-appointment": {
      const day = s.days[p.date];
      if (!day) return s;
      return { ...s, days: { ...s.days, [p.date]: { ...day, appointments: [...day.appointments, p.appointment].sort(byTime) } } };
    }
    case "remove-appointment":
      return mapDays(s, (d) => ({ ...d, appointments: d.appointments.filter((a) => a.id !== p.id) }));
    case "reminder":
      return mapDays(s, (d) => ({ ...d, reminders: d.reminders.map((r) => (r.id === p.id ? { ...r, done: p.done } : r)) }));
  }
}

/** Contagem para a célula do mês: o que ainda está em aberto no dia. */
export function daySummary(d: AgendaDay): { appointments: number; openTasks: number; doneTasks: number; openReminders: number; empty: boolean } {
  const openTasks = d.tasks.filter((t) => !t.done).length;
  const doneTasks = d.tasks.length - openTasks;
  const openReminders = d.reminders.filter((r) => !r.done).length;
  return {
    appointments: d.appointments.length,
    openTasks,
    doneTasks,
    openReminders,
    empty: d.appointments.length === 0 && d.tasks.length === 0 && d.reminders.length === 0,
  };
}

/** Agrupa itens por data, mantendo a ordem de chegada. */
export function groupByDate<T>(items: readonly T[], dateOf: (t: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const it of items) {
    const d = dateOf(it);
    if (!d) continue;
    const list = out.get(d);
    if (list) list.push(it);
    else out.set(d, [it]);
  }
  return out;
}
