/**
 * Roda da vida (decisão 81): áreas da roda, tempo e tarefas por área e a
 * geometria do desenho. Regras puras, sem banco.
 */
import type { Area } from "./types";
import { addDays, weekStart } from "./time";

export const SCORE_MIN = 1;
export const SCORE_MAX = 10;
export const SCORE_OPTIONS = Array.from({ length: SCORE_MAX }, (_, i) => i + 1);
export const NO_AREA = "sem-area";

export type ScorePeriod = "semana" | "mes";

/** Áreas que entram na roda: primeiro nível, ativas e não escondidas das estatísticas. */
export function wheelAreas<A extends Pick<Area, "archived" | "hiddenInStats" | "position" | "name"> & { parentId: string | null }>(areas: readonly A[]): A[] {
  return areas
    .filter((a) => !a.archived && !a.hiddenInStats && a.parentId === null)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, "pt-BR"));
}

/** Área de primeiro nível de uma área (a própria, ou a mãe se for subárea). */
export function rootAreaId(areaId: string | null, parentOf: ReadonlyMap<string, string | null>): string | null {
  if (!areaId) return null;
  return parentOf.get(areaId) ?? areaId;
}

export interface AreaStat {
  /** Minutos registrados: foco + bloco livre + casa/cuidados concluídos. */
  minutes: number;
  focusMin: number;
  houseMin: number;
  tasksDone: number;
  habitChecks: number;
}

const emptyStat = (): AreaStat => ({ minutes: 0, focusMin: 0, houseMin: 0, tasksDone: 0, habitChecks: 0 });

/** `date`: dia local em que aconteceu (para separar por semana ou mês). */
export interface ActivityInput {
  /** Sessões de foco e de bloco livre, já com a área resolvida (tarefa ou projeto). */
  sessions: readonly { areaId: string | null; minutes: number; date?: string }[];
  /** Casa e cuidados concluídos, com a área resolvida e a duração da atividade. */
  house: readonly { areaId: string | null; minutes: number; date?: string }[];
  tasksDone: readonly { areaId: string | null; date?: string }[];
  habitChecks: readonly { areaId: string | null; date?: string }[];
}

/** Só o que aconteceu entre `from` e `to` (inclusive). Itens sem data ficam de fora. */
export function activityBetween(a: ActivityInput, from: string, to: string): ActivityInput {
  const inside = (x: { date?: string }) => !!x.date && x.date >= from && x.date <= to;
  return { sessions: a.sessions.filter(inside), house: a.house.filter(inside), tasksDone: a.tasksDone.filter(inside), habitChecks: a.habitChecks.filter(inside) };
}

/**
 * Soma por área de primeiro nível (subárea soma na mãe). O que não tem área fica
 * em `NO_AREA`.
 */
export function areaStats(input: ActivityInput, parentOf: ReadonlyMap<string, string | null>): Map<string, AreaStat> {
  const out = new Map<string, AreaStat>();
  const get = (areaId: string | null) => {
    const key = rootAreaId(areaId, parentOf) ?? NO_AREA;
    let s = out.get(key);
    if (!s) out.set(key, (s = emptyStat()));
    return s;
  };
  for (const s of input.sessions) {
    const st = get(s.areaId);
    st.focusMin += s.minutes;
    st.minutes += s.minutes;
  }
  for (const h of input.house) {
    const st = get(h.areaId);
    st.houseMin += h.minutes;
    st.minutes += h.minutes;
  }
  for (const t of input.tasksDone) get(t.areaId).tasksDone += 1;
  for (const h of input.habitChecks) get(h.areaId).habitChecks += 1;
  return out;
}

/** Fatia do tempo total (0..1) de cada área. */
export function timeShare(stats: ReadonlyMap<string, AreaStat>): Map<string, number> {
  const total = [...stats.values()].reduce((s, a) => s + a.minutes, 0);
  return new Map([...stats.entries()].map(([k, v]) => [k, total > 0 ? v.minutes / total : 0]));
}

// ---------- Períodos ----------

/** Segunda da semana anterior à de `today` (a semana que se avalia ao planejar). */
export function previousWeekStart(today: string): string {
  return addDays(weekStart(today), -7);
}

/** Primeiro dia do mês de `date`. */
export function monthStartOf(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** Primeiro dia do mês anterior ao de `date`. */
export function previousMonthStart(date: string): string {
  return monthStartOf(addDays(monthStartOf(date), -1));
}

/** Últimos `n` inícios de mês até o de `date`, do mais antigo para o mais novo. */
export function lastMonthStarts(date: string, n: number): string[] {
  const out = [monthStartOf(date)];
  while (out.length < n) out.unshift(previousMonthStart(out[0]!));
  return out;
}

/** Fim (inclusive) do período. */
export function periodEnd(period: ScorePeriod, start: string): string {
  if (period === "semana") return addDays(start, 6);
  const [y, m] = start.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return addDays(next, -1);
}

// ---------- Geometria ----------

export interface Point {
  x: number;
  y: number;
}

/** Ponto do eixo `i` de `n`, começando no topo e girando no sentido horário. */
export function axisPoint(i: number, n: number, r: number, cx: number, cy: number): Point {
  const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
}

/** Polígono das notas (nota ausente vale 0, no centro). */
export function scorePolygon(scores: readonly (number | null)[], r: number, cx: number, cy: number): string {
  return scores
    .map((s, i) => {
      const p = axisPoint(i, scores.length, (r * Math.min(Math.max(s ?? 0, 0), SCORE_MAX)) / SCORE_MAX, cx, cy);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(" ");
}

/** Média das notas presentes, com uma casa decimal; `null` se não houver nota. */
export function averageScore(scores: readonly (number | null)[]): number | null {
  const v = scores.filter((s): s is number => s != null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
}
