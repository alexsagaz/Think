import type { BlockKind, Minutes } from "./types";

export interface TimedItem {
  id: string;
  start: Minutes;
  end: Minutes;
  kind: BlockKind;
}

export interface Overlap {
  a: string;
  b: string;
  /** Trecho sobreposto. */
  start: Minutes;
  end: Minutes;
}

/**
 * Indica se o item ocupa tempo na agenda. `referencia_visual` é só um marcador
 * (ex.: "Cássio limpa o Asta") e não bloqueia outros itens.
 */
export function occupiesTime(kind: BlockKind): boolean {
  return kind !== "referencia_visual";
}

/** Intervalos semiabertos [início, fim): encostar (fim = início) não é sobreposição. */
export function intervalsOverlap(a: { start: Minutes; end: Minutes }, b: { start: Minutes; end: Minutes }): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Todas as sobreposições entre itens que ocupam tempo, ordenadas por início. */
export function findOverlaps(items: readonly TimedItem[]): Overlap[] {
  const relevant = items
    .filter((item) => occupiesTime(item.kind))
    .slice()
    .sort((x, y) => x.start - y.start || x.end - y.end || x.id.localeCompare(y.id));

  const result: Overlap[] = [];
  for (let i = 0; i < relevant.length; i++) {
    const a = relevant[i]!;
    for (let j = i + 1; j < relevant.length; j++) {
      const b = relevant[j]!;
      if (b.start >= a.end) break; // ordenados por início: nenhum outro sobrepõe `a`
      if (intervalsOverlap(a, b)) {
        result.push({ a: a.id, b: b.id, start: Math.max(a.start, b.start), end: Math.min(a.end, b.end) });
      }
    }
  }
  return result;
}

/** Sobreposições de um candidato contra os demais itens (o próprio id é ignorado). */
export function overlapsWith(candidate: TimedItem, others: readonly TimedItem[]): Overlap[] {
  if (!occupiesTime(candidate.kind)) return [];
  return others
    .filter((other) => other.id !== candidate.id && occupiesTime(other.kind) && intervalsOverlap(candidate, other))
    .map((other) => ({
      a: candidate.id,
      b: other.id,
      start: Math.max(candidate.start, other.start),
      end: Math.min(candidate.end, other.end),
    }))
    .sort((x, y) => x.start - y.start);
}
