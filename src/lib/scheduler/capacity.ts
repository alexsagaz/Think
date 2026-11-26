import type { Minutes } from "./types";

export interface Span {
  start: Minutes;
  end: Minutes;
}

/** Trechos livres de um intervalo, descontando os ocupados. */
export function freeSlots(range: Span, occupied: readonly Span[]): Span[] {
  const busy = occupied
    .map((o) => ({ start: Math.max(o.start, range.start), end: Math.min(o.end, range.end) }))
    .filter((o) => o.end > o.start)
    .sort((a, b) => a.start - b.start);
  const free: Span[] = [];
  let cursor = range.start;
  for (const b of busy) {
    if (b.start > cursor) free.push({ start: cursor, end: b.start });
    cursor = Math.max(cursor, b.end);
  }
  if (cursor < range.end) free.push({ start: cursor, end: range.end });
  return free;
}

export function freeMinutes(range: Span, occupied: readonly Span[]): number {
  return freeSlots(range, occupied).reduce((sum, s) => sum + (s.end - s.start), 0);
}

/**
 * Primeiro trecho livre para `duration` minutos.
 * Com `minSession`, aceita um trecho menor (≥ minSession) e devolve só o que cabe
 * (tarefa divisível: o resto continua na fila).
 */
export function firstSlot(range: Span, occupied: readonly Span[], duration: number, minSession?: number): Span | null {
  if (duration <= 0) return null;
  for (const slot of freeSlots(range, occupied)) {
    const size = slot.end - slot.start;
    if (size >= duration) return { start: slot.start, end: slot.start + duration };
    if (minSession !== undefined && size >= minSession) return { start: slot.start, end: slot.end };
  }
  return null;
}
