import { describe, expect, it } from "vitest";
import { findOverlaps } from "./overlap";
import { firstSlot, freeMinutes, freeSlots } from "./capacity";

const block = { start: 570, end: 660 }; // 09:30–11:00

describe("tempo livre dentro do bloco", () => {
  it("calcula trechos livres descontando os ocupados", () => {
    expect(freeSlots(block, [{ start: 600, end: 630 }])).toEqual([
      { start: 570, end: 600 },
      { start: 630, end: 660 },
    ]);
    expect(freeMinutes(block, [{ start: 560, end: 580 }, { start: 650, end: 700 }])).toBe(70);
  });

  it("primeiro trecho livre respeita a duração; divisível aceita trecho menor", () => {
    const occupied = [{ start: 570, end: 620 }, { start: 640, end: 660 }];
    expect(firstSlot(block, occupied, 30)).toBeNull();
    expect(firstSlot(block, occupied, 20)).toEqual({ start: 620, end: 640 });
    expect(firstSlot(block, occupied, 60, 15)).toEqual({ start: 620, end: 640 });
  });

  it("invariante 1: encaixes sucessivos nunca se sobrepõem", () => {
    const occupied: { start: number; end: number }[] = [];
    for (const d of [25, 30, 20, 25]) {
      const slot = firstSlot(block, occupied, d);
      if (slot) occupied.push(slot);
    }
    expect(occupied).toHaveLength(3);
    expect(findOverlaps(occupied.map((s, i) => ({ id: String(i), ...s, kind: "remanejavel_dia" as const })))).toEqual([]);
    expect(occupied.every((s) => s.start >= block.start && s.end <= block.end)).toBe(true);
  });
});
