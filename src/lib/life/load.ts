/** Montagem das avaliações da roda da vida para as telas (decisão 81). */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { HistoryRow } from "@/components/life/history-table";
import type { ScoreArea } from "@/components/life/score-board";
import { loadActivity, loadScores, type AreaScore } from "@/lib/db/life";
import { casaAreaId, loadAreas } from "@/lib/db/routine";
import { activityBetween, areaStats, NO_AREA, type ActivityInput, periodEnd, wheelAreas, type AreaStat, type ScorePeriod } from "@/lib/scheduler/life-wheel";
import type { Area } from "@/lib/scheduler/types";

export function parentMap(areas: readonly Area[]): Map<string, string | null> {
  return new Map(areas.map((a) => [a.id, a.parentId]));
}

/** Estatísticas por área, com a casa sem área indo para a área de Casa. */
export function statsFrom(areas: readonly Area[], activity: ActivityInput): Map<string, AreaStat> {
  const casa = casaAreaId(areas.filter((a) => !a.archived)) ?? casaAreaId(areas);
  return areaStats({ ...activity, house: activity.house.map((h) => ({ ...h, areaId: h.areaId ?? casa })) }, parentMap(areas));
}

export interface ScoreSection {
  areas: ScoreArea[];
  noArea: AreaStat | null;
}

/**
 * Tudo que o quadro de notas precisa para um período: áreas da roda, notas deste
 * período e do anterior, e tempo/tarefas do período. Uma rodada de consultas.
 */
export async function loadScoreSection(
  db: SupabaseClient,
  period: ScorePeriod,
  start: string,
  previousStart: string,
  timezone: string,
): Promise<ScoreSection> {
  const [areas, scores, activity] = await Promise.all([
    loadAreas(db),
    loadScores(db, period, previousStart, start),
    loadActivity(db, start, periodEnd(period, start), timezone),
  ]);
  return buildScoreSection(areas, scores, statsFrom(areas, activity), start, previousStart);
}

export function buildScoreSection(areas: readonly Area[], scores: readonly AreaScore[], stats: ReadonlyMap<string, AreaStat>, start: string, previousStart: string): ScoreSection {
  const at = (areaId: string, ps: string) => scores.find((s) => s.areaId === areaId && s.periodStart === ps) ?? null;
  return {
    areas: wheelAreas(areas).map((a) => {
      const st = stats.get(a.id);
      const cur = at(a.id, start);
      return {
        id: a.id,
        name: a.name,
        color: a.color,
        score: cur?.score ?? null,
        note: cur?.note ?? null,
        previous: at(a.id, previousStart)?.score ?? null,
        minutes: st?.minutes ?? 0,
        tasksDone: st?.tasksDone ?? 0,
        habitChecks: st?.habitChecks ?? 0,
      };
    }),
    noArea: stats.get(NO_AREA) ?? null,
  };
}

/** Linhas da tabela de comparação: notas e minutos de cada área por período. */
export function historyRows(
  areas: readonly Area[],
  scores: readonly AreaScore[],
  activity: ActivityInput,
  period: ScorePeriod,
  starts: readonly string[],
): HistoryRow[] {
  const perStart = new Map(starts.map((st) => [st, statsFrom(areas, activityBetween(activity, st, periodEnd(period, st)))]));
  return wheelAreas(areas).map((a) => ({
    id: a.id,
    name: a.name,
    color: a.color,
    cells: Object.fromEntries(
      starts.map((st) => [
        st,
        { score: scores.find((s) => s.areaId === a.id && s.period === period && s.periodStart === st)?.score ?? null, minutes: perStart.get(st)?.get(a.id)?.minutes ?? 0 },
      ]),
    ),
  }));
}
