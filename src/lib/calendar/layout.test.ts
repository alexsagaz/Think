import { describe, expect, it } from "vitest";
import { assignLanes } from "./layout";

describe("trilhas da grade", () => {
  it("itens sem sobreposição ficam numa trilha só", () => {
    const lanes = assignLanes([
      { id: "a", start: 0, end: 10 },
      { id: "b", start: 10, end: 20 },
    ]);
    expect(lanes.get("a")).toEqual({ lane: 0, lanes: 1 });
    expect(lanes.get("b")).toEqual({ lane: 0, lanes: 1 });
  });

  it("itens sobrepostos ficam lado a lado e reaproveitam trilhas livres", () => {
    const lanes = assignLanes([
      { id: "a", start: 0, end: 60 },
      { id: "b", start: 10, end: 20 },
      { id: "c", start: 30, end: 40 },
      { id: "d", start: 100, end: 110 },
    ]);
    expect(lanes.get("a")).toEqual({ lane: 0, lanes: 2 });
    expect(lanes.get("b")).toEqual({ lane: 1, lanes: 2 });
    expect(lanes.get("c")).toEqual({ lane: 1, lanes: 2 });
    expect(lanes.get("d")).toEqual({ lane: 0, lanes: 1 });
  });
});
