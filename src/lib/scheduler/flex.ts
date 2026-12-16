/**
 * Rotina por capacidade (decisão 70). Regras puras, sem banco e sem rede.
 *
 * - âncoras: trabalho e compromissos com data e hora;
 * - capacidade do dia: quanto do tempo livre a usuária quer usar;
 * - plano do dia: lista curta de tarefas da fila;
 * - hábitos: metas da semana, marcadas por dia;
 * - casa: aparece quando vence, sem acumular atrasos.
 */
import { addDays, isoWeekday } from "./time";
import type { Minutes, Occurrence, RecurringActivity } from "./types";

export const CAPACITY_LEVELS = ["folga", "leve", "normal", "cheio"] as const;
export type CapacityLevel = (typeof CAPACITY_LEVELS)[number];

export const CAPACITY_LABEL: Record<CapacityLevel, string> = {
  folga: "Folga",
  leve: "Leve",
  normal: "Normal",
  cheio: "Cheio",
};

export interface CapacitySettings {
  leveMin: number;
  normalMin: number;
  cheioMin: number;
  defaultLevel: CapacityLevel;
}

export const DEFAULT_CAPACITY: CapacitySettings = { leveMin: 60, normalMin: 150, cheioMin: 240, defaultLevel: "normal" };

/** Duração assumida para tarefa sem estimativa (só para a conta da carga). */
export const UNESTIMATED_TASK_MIN = 30;

export function capacityMinutes(level: CapacityLevel, s: CapacitySettings): number {
  switch (level) {
    case "folga":
      return 0;
    case "leve":
      return s.leveMin;
    case "normal":
      return s.normalMin;
    case "cheio":
      return s.cheioMin;
  }
}

export interface PlanLoad {
  plannedMin: number;
  capacityMin: number;
  /** Positivo: ainda cabe. Negativo: passou da capacidade. */
  remainingMin: number;
  over: boolean;
  /** Tarefas sem estimativa (contadas com `UNESTIMATED_TASK_MIN`). */
  unestimated: number;
}

/**
 * Carga do dia: soma do que falta de cada tarefa planejada (estimativa menos
 * o já feito em sessões de foco) contra a capacidade escolhida.
 */
export function planLoad(
  /** `paused` preenchido (aguardando ou bloqueada, decisão 83): fica fora da conta. */
  tasks: readonly { estimatedMin: number | null; doneMin?: number; done?: boolean; paused?: boolean | string | null }[],
  level: CapacityLevel,
  settings: CapacitySettings,
): PlanLoad {
  let plannedMin = 0;
  let unestimated = 0;
  for (const t of tasks) {
    if (t.done || t.paused) continue;
    if (t.estimatedMin == null) {
      unestimated += 1;
      plannedMin += UNESTIMATED_TASK_MIN;
    } else {
      plannedMin += Math.max(t.estimatedMin - (t.doneMin ?? 0), 0);
    }
  }
  const capacityMin = capacityMinutes(level, settings);
  const remainingMin = capacityMin - plannedMin;
  return { plannedMin, capacityMin, remainingMin, over: remainingMin < 0, unestimated };
}

// ---------- Âncoras e "agora" ----------

export interface Anchor {
  id: string;
  title: string;
  start: Minutes;
  end: Minutes;
  kind: "trabalho" | "compromisso";
}

export type NowState =
  | { kind: "em"; anchor: Anchor }
  | { kind: "proximo"; anchor: Anchor; inMin: number }
  | { kind: "livre" };

/** O que está acontecendo agora entre as âncoras do dia. */
export function nowState(anchors: readonly Anchor[], now: Minutes): NowState {
  const sorted = [...anchors].sort((a, b) => a.start - b.start);
  const current = sorted.find((a) => a.start <= now && now < a.end);
  if (current) return { kind: "em", anchor: current };
  const next = sorted.find((a) => a.start > now);
  if (next) return { kind: "proximo", anchor: next, inMin: next.start - now };
  return { kind: "livre" };
}

// ---------- Hábitos ----------

export interface Habit {
  id: string;
  title: string;
  targetPerWeek: number;
  areaId: string | null;
  active: boolean;
  position: number;
  /** Horário padrão "HH:MM" (decisão 78), opcional. */
  preferredTime: string | null;
}

export interface HabitDay {
  date: string;
  done: boolean;
  isToday: boolean;
  future: boolean;
}

export interface HabitWeek {
  habit: Habit;
  days: HabitDay[];
  done: number;
  met: boolean;
  /** Quantas faltam para a meta. */
  missing: number;
  /** Dias que ainda restam na semana, contando hoje. */
  daysLeft: number;
  /** Ainda dá para cumprir a meta só se fizer em quase todos os dias que restam. */
  tight: boolean;
}

/** Progresso de um hábito numa semana (segunda a domingo). */
export function habitWeek(habit: Habit, checkedDates: ReadonlySet<string>, week: readonly string[], today: string): HabitWeek {
  const days = week.map((date) => ({ date, done: checkedDates.has(date), isToday: date === today, future: date > today }));
  const done = days.filter((d) => d.done).length;
  const missing = Math.max(habit.targetPerWeek - done, 0);
  const daysLeft = days.filter((d) => d.date >= today && !d.done).length;
  return { habit, days, done, met: missing === 0, missing, daysLeft, tight: missing > 0 && missing >= daysLeft };
}

// ---------- Casa ----------

export type HouseStatus = "pendente" | "feita";

/** Casa ou cuidado pessoal (decisão 78): cuidado é a atividade com tema `pessoal`. */
export type HouseKind = "casa" | "cuidado";
export const houseKindOf = (a: Pick<RecurringActivity, "theme">): HouseKind => (a.theme === "pessoal" ? "cuidado" : "casa");

export interface HouseDue {
  activityId: string;
  kind: HouseKind;
  /** Horário do dia "HH:MM": o só de hoje vale mais que o padrão. */
  time: string | null;
  /** O horário veio só deste dia (pode ser limpo para voltar ao padrão). */
  timeIsToday: boolean;
  title: string;
  durationMin: number;
  areaId: string | null;
  /** Data em que venceu (a mais recente até hoje). */
  dueDate: string;
  overdue: boolean;
  status: HouseStatus;
}

/**
 * Tarefas de casa que aparecem hoje. Para cada atividade, vale só o
 * vencimento mais recente (até 6 dias atrás): um atraso aparece uma vez,
 * sem acumular. Feita ou pulada num dia anterior, some; feita hoje, aparece
 * marcada.
 */
export function houseDueToday(
  activities: readonly RecurringActivity[],
  occurrences: readonly Occurrence[],
  today: string,
): HouseDue[] {
  const out: HouseDue[] = [];
  for (const a of activities) {
    if (!a.active || a.weekdays.length === 0) continue;
    let due: string | null = null;
    for (let back = 0; back <= 6; back++) {
      const d = addDays(today, -back);
      if (a.weekdays.includes(isoWeekday(d))) {
        due = d;
        break;
      }
    }
    if (!due) continue;
    const occ = occurrences.find((o) => o.activityId === a.id && o.originalDate === due);
    const resolved = occ && occ.status !== "pendente" && occ.status !== "agendada" && occ.status !== "adiada" && occ.status !== "nao_iniciada";
    const feita = resolved && (occ.status === "concluida" || occ.status === "parcial");
    if (resolved && !(feita && occ.plannedDate === today)) continue;
    out.push({
      activityId: a.id,
      kind: houseKindOf(a),
      time: occ?.plannedTime ?? a.preferredTime,
      timeIsToday: Boolean(occ?.plannedTime),
      title: a.title,
      durationMin: a.durationMin,
      areaId: a.areaId,
      dueDate: due,
      overdue: due < today,
      status: feita ? "feita" : "pendente",
    });
  }
  // Pendentes primeiro; entre elas, as com horário na ordem do relógio.
  return out.sort(
    (x, y) =>
      Number(x.status === "feita") - Number(y.status === "feita") ||
      (x.time ?? "99").localeCompare(y.time ?? "99") ||
      x.dueDate.localeCompare(y.dueDate) ||
      x.title.localeCompare(y.title),
  );
}
