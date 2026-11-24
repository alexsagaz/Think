import { describe, expect, it } from "vitest";
import { findOverlaps, intervalsOverlap, overlapsWith, type TimedItem } from "./overlap";

const item = (id: string, start: number, end: number, kind: TimedItem["kind"] = "ancora_fixa"): TimedItem => ({
  id,
  start,
  end,
  kind,
});

describe("sobreposição", () => {
  it("encostar (fim = início) não é sobreposição", () => {
    expect(intervalsOverlap({ start: 1020, end: 1030 }, { start: 1030, end: 1150 })).toBe(false);
    expect(findOverlaps([item("asta", 1020, 1030), item("estudos", 1030, 1150)])).toEqual([]);
  });

  it("detecta sobreposição parcial e total com o trecho em comum", () => {
    expect(findOverlaps([item("a", 600, 660), item("b", 630, 700), item("c", 610, 620)])).toEqual([
      { a: "a", b: "c", start: 610, end: 620 },
      { a: "a", b: "b", start: 630, end: 660 },
    ]);
  });

  it("referência visual não bloqueia nem é bloqueada", () => {
    const items = [item("cassio", 390, 405, "referencia_visual"), item("tarefa", 380, 420, "remanejavel_dia")];
    expect(findOverlaps(items)).toEqual([]);
    expect(overlapsWith(items[0]!, items)).toEqual([]);
    expect(overlapsWith(item("x", 385, 400), items)).toEqual([{ a: "x", b: "tarefa", start: 385, end: 400 }]);
  });

  it("ignora o próprio item ao verificar um candidato", () => {
    const items = [item("a", 600, 660)];
    expect(overlapsWith(item("a", 610, 670), items)).toEqual([]);
  });

  it("resultado não depende da ordem de entrada", () => {
    const items = [item("b", 630, 700), item("a", 600, 660), item("c", 700, 720)];
    expect(findOverlaps(items)).toEqual(findOverlaps([...items].reverse()));
  });
});
