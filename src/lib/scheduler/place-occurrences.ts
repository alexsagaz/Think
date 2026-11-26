import { firstSlot, type Span } from "./capacity";
import { diffDays } from "./time";
import type { EnergyLevel } from "./types";

export interface CasaBlockSlot {
  blockId: string;
  start: number;
  end: number;
  energy: EnergyLevel;
  /** Trechos já ocupados dentro do bloco. */
  occupied: Span[];
}

export interface CasaDay {
  date: string;
  blocks: CasaBlockSlot[];
}

export interface OccurrenceToPlace {
  key: string;
  activityId: string;
  originalDate: string;
  plannedDate: string;
  title: string;
  durationMin: number;
  energyLevel: EnergyLevel | null;
  /** Quantos dias pode andar (null = qualquer dia da semana). */
  flexDays: number | null;
}

export interface Placement extends Omit<OccurrenceToPlace, "flexDays" | "energyLevel"> {
  date: string;
  blockId: string;
  start: number;
  end: number;
}

export type UnplacedReason = "sem_bloco_casa" | "energia" | "sem_tempo";

export const UNPLACED_LABEL: Record<UnplacedReason, string> = {
  sem_bloco_casa: "não há bloco Casa nos dias possíveis",
  energia: "pede mais energia do que os blocos Casa disponíveis",
  sem_tempo: "falta tempo nos blocos Casa",
};

export interface Unplaced extends Omit<OccurrenceToPlace, "flexDays" | "energyLevel"> {
  reason: UnplacedReason;
}

/**
 * Proposta determinística: cada tarefa de casa vai para o bloco Casa do dia
 * previsto ou do dia mais próximo (empate: o dia anterior), sem sobrepor nada.
 * Só blocos Casa recebem itens (âncoras e pausas nunca).
 */
export function proposeOccurrencePlacements(
  occurrences: readonly OccurrenceToPlace[],
  days: readonly CasaDay[],
): { placed: Placement[]; unplaced: Unplaced[] } {
  const occupied = new Map<string, Span[]>();
  for (const d of days) for (const b of d.blocks) occupied.set(`${d.date}|${b.blockId}`, [...b.occupied]);

  const ordered = [...occurrences].sort(
    (a, b) =>
      a.plannedDate.localeCompare(b.plannedDate) ||
      b.durationMin - a.durationMin ||
      a.title.localeCompare(b.title) ||
      a.key.localeCompare(b.key),
  );

  const placed: Placement[] = [];
  const unplaced: Unplaced[] = [];

  for (const occ of ordered) {
    const candidates = days
      .map((d) => ({ d, dist: diffDays(occ.plannedDate, d.date) }))
      .filter(({ dist }) => occ.flexDays === null || Math.abs(dist) <= occ.flexDays)
      .sort((x, y) => Math.abs(x.dist) - Math.abs(y.dist) || x.dist - y.dist);

    const blocks = candidates.flatMap(({ d }) => d.blocks.map((b) => ({ d, b })));
    let reason: UnplacedReason = blocks.length === 0 ? "sem_bloco_casa" : "sem_tempo";
    let done = false;
    let energyOk = false;

    for (const { d, b } of blocks) {
      if (occ.energyLevel !== null && occ.energyLevel > b.energy) continue;
      energyOk = true;
      const key = `${d.date}|${b.blockId}`;
      const slot = firstSlot(b, occupied.get(key) ?? [], occ.durationMin);
      if (!slot) continue;
      occupied.get(key)!.push(slot);
      const { flexDays: _f, energyLevel: _e, ...rest } = occ;
      placed.push({ ...rest, date: d.date, blockId: b.blockId, start: slot.start, end: slot.end });
      done = true;
      break;
    }
    if (!done) {
      if (blocks.length > 0 && !energyOk) reason = "energia";
      const { flexDays: _f, energyLevel: _e, ...rest } = occ;
      unplaced.push({ ...rest, reason });
    }
  }
  return { placed, unplaced };
}
