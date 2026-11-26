import { addDays, diffDays, isoWeekday } from "./time";
import type { Occurrence, RecurringActivity } from "./types";

export interface PlannedOccurrence {
  activityId: string;
  originalDate: string;
  plannedDate: string;
}

/**
 * Ocorrências que faltam na semana (sem duplicar o que já existe para a mesma
 * atividade e data original). Atividades com intervalo ideal (ex.: plantas a
 * cada ~3 dias) mantêm pelo menos `intervalo − 1` dias da ocorrência anterior.
 */
export function generateWeekOccurrences(
  activities: readonly RecurringActivity[],
  weekDates: readonly string[],
  existing: readonly Pick<Occurrence, "activityId" | "originalDate" | "plannedDate" | "status">[],
): PlannedOccurrence[] {
  const out: PlannedOccurrence[] = [];
  for (const activity of activities) {
    if (!activity.active || activity.weekdays.length === 0) continue;
    const mine = existing.filter((o) => o.activityId === activity.id);
    const taken = new Set(mine.map((o) => o.originalDate));
    const plannedSoFar = mine.filter((o) => o.status !== "cancelada").map((o) => o.plannedDate);

    for (const date of weekDates) {
      if (!activity.weekdays.includes(isoWeekday(date))) continue;
      if (taken.has(date)) continue;
      let planned = date;
      const minGap = activity.targetIntervalDays ? activity.targetIntervalDays - 1 : 0;
      if (minGap > 0) {
        const previous = plannedSoFar.filter((p) => p <= date).sort().at(-1);
        if (previous && diffDays(previous, date) < minGap) planned = addDays(previous, minGap);
      }
      out.push({ activityId: activity.id, originalDate: date, plannedDate: planned });
      plannedSoFar.push(planned);
    }
  }
  return out.sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.activityId.localeCompare(b.activityId));
}
