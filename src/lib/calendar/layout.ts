/**
 * Distribuição visual de itens sobrepostos em "trilhas" lado a lado.
 * Pura e determinística; usada só para desenhar a grade.
 */
export interface LaneInput {
  id: string;
  start: number;
  end: number;
}

export interface LaneAssignment {
  lane: number;
  /** Número de trilhas do grupo de itens sobrepostos ao qual o item pertence. */
  lanes: number;
}

export function assignLanes(items: readonly LaneInput[]): Map<string, LaneAssignment> {
  const sorted = items.slice().sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));
  const result = new Map<string, LaneAssignment>();

  let group: { id: string; lane: number }[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -Infinity;

  const flush = () => {
    const lanes = Math.max(1, laneEnds.length);
    for (const entry of group) result.set(entry.id, { lane: entry.lane, lanes });
    group = [];
    laneEnds = [];
  };

  for (const item of sorted) {
    if (item.start >= groupEnd) {
      flush();
      groupEnd = -Infinity;
    }
    let lane = laneEnds.findIndex((end) => end <= item.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.end);
    } else {
      laneEnds[lane] = item.end;
    }
    group.push({ id: item.id, lane });
    groupEnd = Math.max(groupEnd, item.end);
  }
  flush();
  return result;
}
