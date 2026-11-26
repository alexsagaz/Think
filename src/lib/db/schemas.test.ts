import { describe, expect, it } from "vitest";
import { blockInputSchema, blockRowSchema, moveBlockInputSchema } from "./schemas";

const valid = {
  profileId: "6f1f7c1e-5b6f-4a8e-9c1e-2b3d4e5f6a7b",
  title: "Bloco de estudos",
  weekdays: null,
  start: "17:10",
  end: "19:10",
  kind: "remanejavel_dia" as const,
  theme: "estudos" as const,
  energyLevel: 4 as const,
  acceptsTasks: true,
  active: true,
  notes: "  ",
};

describe("validação de entrada de bloco", () => {
  it("aceita um bloco válido e normaliza observações vazias", () => {
    const parsed = blockInputSchema.parse(valid);
    expect(parsed.notes).toBeNull();
  });

  it("rejeita fim igual ou anterior ao início", () => {
    expect(blockInputSchema.safeParse({ ...valid, end: "17:10" }).success).toBe(false);
    expect(blockInputSchema.safeParse({ ...valid, end: "16:00" }).success).toBe(false);
  });

  it("rejeita energia fora de 1–5, horário inválido, título vazio e dia inválido", () => {
    expect(blockInputSchema.safeParse({ ...valid, energyLevel: 6 }).success).toBe(false);
    expect(blockInputSchema.safeParse({ ...valid, energyLevel: 0 }).success).toBe(false);
    expect(blockInputSchema.safeParse({ ...valid, start: "7:00" }).success).toBe(false);
    expect(blockInputSchema.safeParse({ ...valid, title: "   " }).success).toBe(false);
    expect(blockInputSchema.safeParse({ ...valid, weekdays: [8] }).success).toBe(false);
    expect(blockInputSchema.safeParse({ ...valid, weekdays: [] }).success).toBe(false);
  });

  it("valida o movimento de bloco", () => {
    expect(
      moveBlockInputSchema.safeParse({ blockId: valid.profileId, weekday: 2, start: "10:00", end: "09:00", scope: "dia" }).success,
    ).toBe(false);
    expect(
      moveBlockInputSchema.safeParse({ blockId: valid.profileId, weekday: 2, start: "10:00", end: "11:00", scope: "dia" }).success,
    ).toBe(true);
  });
});

describe("conversão de linhas do banco", () => {
  it("converte horários do Postgres (HH:MM:SS) em minutos", () => {
    const block = blockRowSchema.parse({
      id: valid.profileId,
      profile_id: valid.profileId,
      title: "X",
      weekdays: [5, 1],
      start_time: "09:30:00",
      end_time: "11:00:00",
      kind: "remanejavel_semana",
      theme: "artesanato",
      energy_level: 4,
      accepts_tasks: true,
      active: true,
      notes: null,
      is_habit: false,
    });
    expect(block).toMatchObject({ start: 570, end: 660, weekdays: [1, 5], profileId: valid.profileId });
  });

  it("rejeita valores fora do domínio vindos do banco", () => {
    expect(
      blockRowSchema.safeParse({
        id: valid.profileId,
        profile_id: valid.profileId,
        title: "X",
        weekdays: null,
        start_time: "09:30:00",
        end_time: "11:00:00",
        kind: "outro",
        theme: null,
        energy_level: null,
        accepts_tasks: false,
        active: true,
        notes: null,
      }).success,
    ).toBe(false);
  });
});
