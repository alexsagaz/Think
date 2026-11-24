import { blocksForWeekday, profileForWeekday } from "./routine";
import { DEFAULT_TIMEZONE, isoWeekday, weekDates, zonedInstant } from "./time";
import type { Routine, RoutineBlock, RoutineProfile, Weekday } from "./types";

export interface ProjectedBlock {
  block: RoutineBlock;
  date: string;
  /** Instantes absolutos (ISO 8601, UTC) no fuso da usuária. */
  startAt: string;
  endAt: string;
}

export interface ProjectedDay {
  date: string;
  weekday: Weekday;
  profile: RoutineProfile | null;
  items: ProjectedBlock[];
}

/** Aplica o modelo semanal a uma data de calendário. */
export function projectDay(routine: Routine, date: string, timezone: string = DEFAULT_TIMEZONE): ProjectedDay {
  const weekday = isoWeekday(date);
  return {
    date,
    weekday,
    profile: profileForWeekday(routine.profiles, weekday),
    items: blocksForWeekday(routine, weekday).map((block) => ({
      block,
      date,
      startAt: zonedInstant(date, block.start, timezone).toISOString(),
      endAt: zonedInstant(date, block.end, timezone).toISOString(),
    })),
  };
}

/** Aplica o modelo à semana (segunda → domingo) que contém `date`. */
export function projectWeek(routine: Routine, date: string, timezone: string = DEFAULT_TIMEZONE): ProjectedDay[] {
  return weekDates(date).map((day) => projectDay(routine, day, timezone));
}

/** Bloco em andamento e próximo bloco, considerando apenas itens que ocupam tempo. */
export function currentAndNext(day: ProjectedDay, minutes: number): { current: ProjectedBlock | null; next: ProjectedBlock | null } {
  const timed = day.items.filter((item) => item.block.kind !== "referencia_visual");
  const current = timed.find((item) => item.block.start <= minutes && minutes < item.block.end) ?? null;
  const next = timed.find((item) => item.block.start > minutes) ?? null;
  return { current, next };
}
