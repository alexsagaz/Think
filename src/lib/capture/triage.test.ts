import { describe, expect, it } from "vitest";
import { triageSchema } from "./triage";

const id = "6f1f7c1e-5b6f-4a8e-9c1e-2b3d4e5f6a7b";

describe("triagem: cada tipo exige os campos certos", () => {
  it("lembrete exige data válida; hora é opcional", () => {
    expect(triageSchema.safeParse({ type: "lembrete", itemId: id, remindOn: "2026-11-30" }).success).toBe(true);
    expect(triageSchema.safeParse({ type: "lembrete", itemId: id }).success).toBe(false);
    expect(triageSchema.safeParse({ type: "lembrete", itemId: id, remindOn: "30/11" }).success).toBe(false);
  });

  it("tarefa aceita tudo opcional, mas valida faixas", () => {
    const base = { type: "tarefa", itemId: id, areaId: null, projectId: null, estimatedMin: null, energyLevel: null, deadline: null };
    expect(triageSchema.safeParse(base).success).toBe(true);
    expect(triageSchema.safeParse({ ...base, energyLevel: 6 }).success).toBe(false);
    expect(triageSchema.safeParse({ ...base, estimatedMin: 2 }).success).toBe(false);
  });

  it("projeto limita passos e normaliza objetivo vazio", () => {
    const r = triageSchema.parse({ type: "projeto", itemId: id, areaId: null, goal: "  ", steps: ["a", "b"] });
    expect(r.type === "projeto" && r.goal).toBe(null);
    expect(triageSchema.safeParse({ type: "projeto", itemId: id, areaId: null, steps: Array(11).fill("x") }).success).toBe(false);
  });

  it("nota, ideia e arquivar (decisão 75)", () => {
    expect(triageSchema.safeParse({ type: "nota", itemId: id, title: "Leitura", areaId: null }).success).toBe(true);
    expect(triageSchema.safeParse({ type: "ideia", itemId: id, title: "x".repeat(201), areaId: null }).success).toBe(false);
    expect(triageSchema.safeParse({ type: "arquivar", itemId: id }).success).toBe(true);
    expect(triageSchema.safeParse({ type: "arquivar", itemId: "nao-e-uuid" }).success).toBe(false);
  });

  it("tipo desconhecido é rejeitado", () => {
    expect(triageSchema.safeParse({ type: "outro", itemId: id }).success).toBe(false);
  });
});
