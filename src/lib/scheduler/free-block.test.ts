import { describe, expect, it } from "vitest";
import { blockElapsedMs, MAX_BLOCK_MIN, nextAnchorAfter, splitMinutes, toggleDone } from "./free-block";

const MIN = 60_000;

describe("blockElapsedMs", () => {
  it("conta para cima a partir do início", () => {
    expect(blockElapsedMs(1_000_000, 1_000_000 + 42 * MIN)).toBe(42 * MIN);
  });
  it("não fica negativo nem passa do limite de 12 h", () => {
    expect(blockElapsedMs(1_000_000, 0)).toBe(0);
    expect(blockElapsedMs(0, 20 * 60 * MIN)).toBe(MAX_BLOCK_MIN * MIN);
  });
});

describe("nextAnchorAfter", () => {
  const anchors = [
    { title: "Trabalho", start: 8 * 60 },
    { title: "Dentista", start: 18 * 60 },
    { title: "Aula", start: 16 * 60 },
  ];
  it("acha o próximo pelo horário, não pela ordem da lista", () => {
    expect(nextAnchorAfter(anchors, 15 * 60 + 10)).toEqual({ title: "Aula", start: 16 * 60, inMin: 50 });
  });
  it("nada depois de agora: null", () => {
    expect(nextAnchorAfter(anchors, 19 * 60)).toBeNull();
  });
});

describe("splitMinutes", () => {
  it("divide igual e dá o resto às primeiras", () => {
    expect(splitMinutes(80, 2)).toEqual([40, 40]);
    expect(splitMinutes(10, 3)).toEqual([4, 3, 3]);
    expect(splitMinutes(10, 3).reduce((a, b) => a + b, 0)).toBe(10);
  });
  it("zero partes ou tempo negativo", () => {
    expect(splitMinutes(10, 0)).toEqual([]);
    expect(splitMinutes(-5, 2)).toEqual([0, 0]);
  });
});

describe("toggleDone", () => {
  it("marca, desmarca e mantém a ordem do bloco", () => {
    const ids = ["a", "b", "c"];
    expect(toggleDone(ids, [], "c")).toEqual(["c"]);
    expect(toggleDone(ids, ["c"], "a")).toEqual(["a", "c"]);
    expect(toggleDone(ids, ["a", "c"], "a")).toEqual(["c"]);
  });
  it("ignora ids que não são do bloco", () => {
    expect(toggleDone(["a"], ["x"], "a")).toEqual(["a"]);
  });
});
