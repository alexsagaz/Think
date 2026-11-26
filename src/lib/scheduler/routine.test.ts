import { describe, expect, it } from "vitest";
import {
  blocksForWeekday,
  conflictsForBlockChange,
  effectiveWeekdays,
  findRoutineConflicts,
  profileForWeekday,
  weekdayAssignmentIssues,
} from "./routine";
import type { Routine, RoutineBlock } from "./types";

const block = (over: Partial<RoutineBlock> & Pick<RoutineBlock, "id" | "start" | "end">): RoutineBlock => ({
  profileId: "p1",
  title: over.id,
  weekdays: null,
  kind: "ancora_fixa",
  theme: null,
  energyLevel: null,
  acceptsTasks: false,
  active: true,
  notes: null,
  isHabit: false,
  areaId: null,
  ...over,
});

const routine: Routine = {
  profiles: [
    { id: "p1", key: "standard", name: "Padrão", weekdays: [1, 2, 3, 5] },
    { id: "p2", key: "thursday_exception", name: "Quinta", weekdays: [4] },
  ],
  blocks: [
    block({ id: "asta", start: 360, end: 375 }),
    block({ id: "seg", start: 570, end: 660, weekdays: [1], kind: "remanejavel_semana" }),
    block({ id: "ter", start: 570, end: 660, weekdays: [2], kind: "remanejavel_semana" }),
    block({ id: "inativo", start: 570, end: 600, active: false }),
    block({ id: "arte", start: 630, end: 690, profileId: "p2" }),
  ],
};

describe("dias efetivos e perfil do dia", () => {
  it("weekdays null segue os dias do perfil; dias fora do perfil ficam dormentes", () => {
    expect(effectiveWeekdays({ weekdays: null }, { weekdays: [1, 2, 3, 5] })).toEqual([1, 2, 3, 5]);
    expect(effectiveWeekdays({ weekdays: [5, 4] }, { weekdays: [1, 2, 3, 5] })).toEqual([5]);
  });

  it("cada dia usa o seu perfil e só blocos ativos", () => {
    expect(profileForWeekday(routine.profiles, 4)?.key).toBe("thursday_exception");
    expect(profileForWeekday(routine.profiles, 6)).toBeNull();
    expect(blocksForWeekday(routine, 1).map((b) => b.id)).toEqual(["asta", "seg"]);
    expect(blocksForWeekday(routine, 2).map((b) => b.id)).toEqual(["asta", "ter"]);
    expect(blocksForWeekday(routine, 4).map((b) => b.id)).toEqual(["arte"]);
    expect(blocksForWeekday(routine, 6)).toEqual([]);
  });
});

describe("conflitos de alteração", () => {
  it("não há conflitos na rotina de exemplo", () => {
    expect(findRoutineConflicts(routine)).toEqual([]);
  });

  it("aponta conflito em cada dia afetado pela alteração", () => {
    const moved = { ...routine.blocks[0]!, start: 600, end: 615 }; // Asta sobre os blocos temáticos
    expect(conflictsForBlockChange(routine, moved)).toEqual([
      { weekday: 1, blockId: "asta", otherBlockId: "seg", start: 600, end: 615 },
      { weekday: 2, blockId: "asta", otherBlockId: "ter", start: 600, end: 615 },
    ]);
  });

  it("um bloco de outro perfil não conflita", () => {
    const novo = block({ id: "novo", start: 630, end: 690, weekdays: [5] });
    expect(conflictsForBlockChange(routine, novo)).toEqual([]);
  });

  it("bloco desativado não gera conflito", () => {
    const novo = block({ id: "novo", start: 360, end: 400, active: false });
    expect(conflictsForBlockChange(routine, novo)).toEqual([]);
  });
});

describe("atribuição de dias", () => {
  it("aponta dias sem perfil e dias duplicados", () => {
    expect(weekdayAssignmentIssues(routine.profiles)).toEqual({ missing: [6, 7], duplicated: [] });
    expect(
      weekdayAssignmentIssues([
        { id: "a", key: "a", name: "A", weekdays: [1, 2, 3, 4, 5, 6, 7] },
        { id: "b", key: "b", name: "B", weekdays: [7] },
      ]),
    ).toEqual({ missing: [], duplicated: [7] });
  });
});
