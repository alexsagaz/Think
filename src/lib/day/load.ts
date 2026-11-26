/** Carregamento das visões por data (servidor). */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DayPlanView } from "@/components/day/types";
import { loadItems, loadOccurrences } from "@/lib/db/day";
import { loadRecurring } from "@/lib/db/routine";
import { projectDay } from "@/lib/scheduler/projection";
import { addDays } from "@/lib/scheduler/time";
import type { Routine } from "@/lib/scheduler/types";
import { carryForwardFilter, toDayPlanView, unplacedOccurrences } from "./views";

/**
 * Planos de várias datas. `carryForward`: as pendências de casa de até 6 dias
 * antes aparecem no próprio dia (usado no Hoje); senão, só as do dia.
 */
export async function loadDayPlans(
  db: SupabaseClient,
  routine: Routine,
  dates: string[],
  timezone: string,
  carryForward = false,
): Promise<DayPlanView[]> {
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  const [items, occurrences, activities] = await Promise.all([
    loadItems(db, first, last, timezone),
    loadOccurrences(db, carryForward ? addDays(first, -6) : first, last),
    loadRecurring(db),
  ]);
  return dates.map((date) =>
    toDayPlanView(
      projectDay(routine, date, timezone),
      routine,
      items,
      unplacedOccurrences(occurrences, items, activities, carryForward ? carryForwardFilter(date) : (o) => o.plannedDate === date),
    ),
  );
}
