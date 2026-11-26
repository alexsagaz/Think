import { describe, expect, it } from "vitest";
import { proposeOccurrencePlacements, type CasaDay, type OccurrenceToPlace } from "./place-occurrences";

const casa = (date: string, occupied: { start: number; end: number }[] = []): CasaDay => ({
  date,
  blocks: [{ blockId: `casa-${date}`, start: 660, end: 690, energy: 4, occupied }],
});
// semana 30/11: casa só seg, ter, qua, sex
const days: CasaDay[] = [casa("2026-11-30"), casa("2026-12-01"), casa("2026-12-02"), casa("2026-12-04")];

const occ = (key: string, plannedDate: string, durationMin: number, over: Partial<OccurrenceToPlace> = {}): OccurrenceToPlace => ({
  key,
  activityId: key,
  originalDate: plannedDate,
  plannedDate,
  title: key,
  durationMin,
  energyLevel: 2,
  flexDays: null,
  ...over,
});

describe("proposta de horários da casa", () => {
  it("encaixa no bloco Casa do dia previsto", () => {
    const { placed, unplaced } = proposeOccurrencePlacements([occ("aspirar", "2026-11-30", 20)], days);
    expect(unplaced).toEqual([]);
    expect(placed[0]).toMatchObject({ date: "2026-11-30", start: 660, end: 680 });
  });

  it("sábado sem bloco Casa vai para o dia útil mais próximo (sexta)", () => {
    const { placed } = proposeOccurrencePlacements([occ("lavar", "2026-12-05", 20)], days);
    expect(placed[0]).toMatchObject({ date: "2026-12-04", blockId: "casa-2026-12-04" });
  });

  it("quarta com 75 min: o que não cabe vai para o dia vizinho e o resto fica sem horário", () => {
    const { placed, unplaced } = proposeOccurrencePlacements(
      [occ("sala", "2026-12-02", 30), occ("banheiro", "2026-12-02", 30), occ("pano", "2026-12-02", 15)],
      [casa("2026-12-01", [{ start: 660, end: 690 }]), casa("2026-12-02"), casa("2026-12-04", [{ start: 660, end: 690 }])],
    );
    expect(placed.map((p) => [p.key, p.date])).toEqual([["banheiro", "2026-12-02"]]);
    expect(unplaced.map((u) => [u.key, u.reason])).toEqual([
      ["sala", "sem_tempo"],
      ["pano", "sem_tempo"],
    ]);
  });

  it("plantas só andam ±1 dia", () => {
    const { placed, unplaced } = proposeOccurrencePlacements(
      [occ("plantas", "2026-12-06", 10, { flexDays: 1 })],
      days,
    );
    expect(placed).toEqual([]);
    expect(unplaced[0]?.reason).toBe("sem_bloco_casa");
  });

  it("respeita energia e nunca sobrepõe itens já existentes no bloco", () => {
    const res = proposeOccurrencePlacements([occ("pesado", "2026-11-30", 20, { energyLevel: 5 })], days);
    expect(res.unplaced[0]?.reason).toBe("energia");
    const res2 = proposeOccurrencePlacements([occ("a", "2026-11-30", 20)], [casa("2026-11-30", [{ start: 660, end: 675 }])]);
    expect(res2.unplaced[0]?.reason).toBe("sem_tempo");
  });

  it("é determinística", () => {
    const input = [occ("b", "2026-12-01", 15), occ("a", "2026-12-01", 15), occ("c", "2026-11-30", 30)];
    expect(proposeOccurrencePlacements(input, days)).toEqual(proposeOccurrencePlacements([...input].reverse(), days));
  });
});
