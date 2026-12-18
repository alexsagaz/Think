/** Carregamento das visões por data (servidor). */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DayPlanView } from "@/components/day/types";
import { loadItems, loadOccurrences } from "@/lib/db/day";
import { loadRecurring } from "@/lib/db/routine";
import { projectDay } from "@/lib/scheduler/projection";
import { addDays } from "@/lib/scheduler/time";
import type { DayItem, Occurrence, RecurringActivity, Routine } from "@/lib/scheduler/types";
import { carryForwardFilter, toDayPlanView, unplacedOccurrences } from "./views";

export interface DayData {
  items: DayItem[];
  occurrences: Occurrence[];
  activities: RecurringActivity[];
}

/**
 * Busca os dados por data de um intervalo, sem depender da rotina. Assim a
 * página pode buscar a rotina e estes dados ao mesmo tempo (decisão 53).
 * `carryForward`: inclui as pendências de casa de até 6 dias antes.
 */
export async function fetchDayData(
  db: SupabaseClient,
  dates: readonly string[],
  timezone: string,
  carryForward = false,
): Promise<DayData> {
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  const [items, occurrences, activities] = await Promise.all([
    loadItems(db, first, last, timezone),
    loadOccurrences(db, carryForward ? addDays(first, -6) : first, last),
    loadRecurring(db),
  ]);
  return { items, occurrences, activities };
}

/** Monta os planos de cada data (regra pura, sem banco). */
export function buildDayPlans(
  routine: Routine,
  data: DayData,
  dates: readonly string[],
  timezone: string,
  carryForward = false,
): DayPlanView[] {
  return dates.map((date) =>
    toDayPlanView(
      projectDay(routine, date, timezone),
      routine,
      data.items,
      unplacedOccurrences(
        data.occurrences,
        data.items,
        data.activities,
        carryForward ? carryForwardFilter(date) : (o) => o.plannedDate === date,
      ),
    ),
  );
}

/** Atalho para quem já tem a rotina carregada. */
export async function loadDayPlans(
  db: SupabaseClient,
  routine: Routine,
  dates: string[],
  timezone: string,
  carryForward = false,
): Promise<DayPlanView[]> {
  return buildDayPlans(routine, await fetchDayData(db, dates, timezone, carryForward), dates, timezone, carryForward);
}
