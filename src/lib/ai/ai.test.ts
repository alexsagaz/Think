import { describe, expect, it } from "vitest";
import { z } from "zod";
import { organizeCapture, requiredMissing, sanitizeItem } from "./capture";
import type { AiContext } from "./context";
import { createGeminiProvider, parseJsonText } from "./gemini-core";
import { AiError, askJson, toProviderSchema, type AiProvider } from "./provider";
import { sanitizeSuggestion, suggestTaskFields } from "./task-fill";

const AREA = "11111111-1111-4111-8111-111111111111";
const PROJ = "22222222-2222-4222-8222-222222222222";
const ctx: AiContext = {
  today: "2026-12-08",
  weekday: "terça-feira",
  areas: [{ id: AREA, name: "Saúde", parentName: null }],
  projects: [{ id: PROJ, name: "Clube de cartas", areaName: "Criatividade" }],
};

const fixed = (value: unknown): AiProvider => ({ name: "fake", generateJson: async () => value });

function geminiResponse(obj: unknown, status = 200) {
  return new Response(status === 200 ? JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }) : String(obj), { status });
}

describe("provider", () => {
  it("schema só com palavras aceitas", () => {
    const s = toProviderSchema(z.object({ d: z.string().regex(/^\d+$/), n: z.number().int().min(1).nullable() }));
    expect(s).not.toHaveProperty("$schema");
    expect(JSON.stringify(s)).not.toContain("pattern");
    // Limites ficam só no zod: o Gemini recusa schemas com eles ("too many states").
    expect(JSON.stringify(s)).not.toContain("minimum");
    expect(JSON.stringify(toProviderSchema(z.object({ l: z.array(z.string().max(9)).max(15) })))).not.toMatch(/maxItems|maxLength/);
  });

  it("askJson recusa formato inesperado", async () => {
    await expect(askJson(fixed({ x: 1 }), "s", "u", z.object({ y: z.string() }))).rejects.toMatchObject({ kind: "resposta" });
  });

  it("parseJsonText tolera cerca de código", () => {
    expect(parseJsonText('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => parseJsonText("não é json")).toThrow(AiError);
  });
});

describe("gemini (fetch falso)", () => {
  it("manda a chave no cabeçalho, o schema e devolve o JSON", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const p = createGeminiProvider({
      apiKey: "k",
      model: "m",
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return geminiResponse({ ok: true });
      }) as typeof fetch,
    });
    expect(await p.generateJson({ system: "s", user: "u", schema: { type: "object" } })).toEqual({ ok: true });
    expect(calls[0]!.url).toContain("/models/m:generateContent");
    expect((calls[0]!.init.headers as Record<string, string>)["x-goog-api-key"]).toBe("k");
    expect(JSON.parse(String(calls[0]!.init.body)).generationConfig.responseJsonSchema).toEqual({ type: "object" });
  });

  it("schema recusado: tenta de novo sem schema", async () => {
    const bodies: { generationConfig: Record<string, unknown> }[] = [];
    const p = createGeminiProvider({
      apiKey: "k",
      fetch: (async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)));
        return bodies.length === 1 ? geminiResponse("Invalid JSON payload: unknown name responseJsonSchema", 400) : geminiResponse({ ok: 1 });
      }) as typeof fetch,
    });
    expect(await p.generateJson({ system: "s", user: "u", schema: {} })).toEqual({ ok: 1 });
    expect(bodies[1]!.generationConfig).not.toHaveProperty("responseJsonSchema");
  });

  it("erros viram mensagens claras", async () => {
    const withStatus = (status: number, text = "x") =>
      createGeminiProvider({ apiKey: "k", retryDelayMs: 0, fetch: (async () => geminiResponse(text, status)) as unknown as typeof fetch });
    await expect(withStatus(429).generateJson({ system: "", user: "", schema: {} })).rejects.toMatchObject({ kind: "cota" });
    await expect(withStatus(403).generateJson({ system: "", user: "", schema: {} })).rejects.toMatchObject({ kind: "chave" });
    await expect(withStatus(400, "API key not valid").generateJson({ system: "", user: "", schema: {} })).rejects.toMatchObject({ kind: "chave" });
    await expect(withStatus(503).generateJson({ system: "", user: "", schema: {} })).rejects.toMatchObject({ kind: "ocupada" });
    await expect(withStatus(404).generateJson({ system: "", user: "", schema: {} })).rejects.toMatchObject({ kind: "rede" });
  });

  it("tempo esgotado vira 'sobrecarregada'; falha de rede vira 'rede'", async () => {
    const throwing = (err: Error) => createGeminiProvider({ apiKey: "k", fetch: (async () => { throw err; }) as unknown as typeof fetch });
    await expect(throwing(new DOMException("t", "TimeoutError")).generateJson({ system: "", user: "", schema: {} })).rejects.toMatchObject({ kind: "ocupada" });
    await expect(throwing(new TypeError("fetch failed")).generateJson({ system: "", user: "", schema: {} })).rejects.toMatchObject({ kind: "rede" });
  });

  it("Google sobrecarregado (503): tenta de novo uma vez", async () => {
    let n = 0;
    const p = createGeminiProvider({
      apiKey: "k",
      retryDelayMs: 0,
      fetch: (async () => (++n === 1 ? geminiResponse("high demand", 503) : geminiResponse({ ok: 2 }))) as unknown as typeof fetch,
    });
    expect(await p.generateJson({ system: "", user: "", schema: {} })).toEqual({ ok: 2 });
    expect(n).toBe(2);
  });
});

describe("completar tarefa", () => {
  it("valida ids e ajusta duração e prazo", async () => {
    const s = await suggestTaskFields(
      fixed({ areaId: AREA, projectId: null, estimatedMin: 43, priority: 2, energyLevel: 3, deadline: "2026-12-11", reason: "Consulta pede pouco tempo." }),
      ctx,
      { title: "Marcar dentista até sexta", notes: "" },
    );
    expect(s).toMatchObject({ areaId: AREA, estimatedMin: 45, deadline: "2026-12-11", priority: 2 });
  });

  it("id inventado é recusado", async () => {
    await expect(
      suggestTaskFields(fixed({ areaId: "33333333-3333-4333-8333-333333333333", projectId: null, estimatedMin: null, priority: null, energyLevel: null, deadline: null, reason: "" }), ctx, {
        title: "x",
        notes: "",
      }),
    ).rejects.toMatchObject({ kind: "resposta" });
  });

  it("prazo no passado ou inválido some", () => {
    const base = { areaId: null, projectId: null, estimatedMin: null, priority: null, energyLevel: null, reason: " ok " };
    expect(sanitizeSuggestion({ ...base, deadline: "2026-12-01" }, "2026-12-08").deadline).toBeNull();
    expect(sanitizeSuggestion({ ...base, deadline: "sexta" }, "2026-12-08")).toMatchObject({ deadline: null, reason: "ok" });
  });
});

describe("organizar captura", () => {
  const raw = (extra: Record<string, unknown>) => ({
    kind: "tarefa",
    title: "Item",
    date: null,
    start: null,
    end: null,
    estimatedMin: null,
    areaId: null,
    projectId: null,
    notes: null,
    questions: [],
    ...extra,
  });

  it("separa itens e mantém só perguntas do que falta", async () => {
    const items = await organizeCapture(
      fixed({
        items: [
          raw({ kind: "compromisso", title: "Dentista", date: "2026-12-10", questions: [{ field: "start", question: "Que horas é o dentista?" }, { field: "date", question: "Que dia?" }] }),
          raw({ kind: "compra", title: "Leite", date: "2026-12-10", areaId: AREA }),
          raw({ title: "Cortar papéis", estimatedMin: 33, projectId: PROJ, questions: [{ field: "start", question: "Hora?" }] }),
        ],
      }),
      ctx,
      "dentista quinta, comprar leite e cortar os papéis do clube",
    );
    expect(items).toHaveLength(3);
    expect(items[0]!.questions).toEqual({ start: "Que horas é o dentista?" });
    expect(items[1]).toMatchObject({ kind: "compra", date: null, areaId: null });
    expect(items[2]).toMatchObject({ estimatedMin: 35, projectId: PROJ, questions: {} });
  });

  it("lista solta (resposta sem schema) também é aceita", async () => {
    const items = await organizeCapture(fixed([raw({ kind: "compra", title: "Leite" })]), ctx, "comprar leite");
    expect(items).toEqual([expect.objectContaining({ kind: "compra", title: "Leite" })]);
  });

  it("compromisso sem dia e hora ganha perguntas padrão; hora inválida vira null", () => {
    const it2 = sanitizeItem(raw({ kind: "compromisso", title: "Reunião", start: "25:00", end: "10:00" }) as never);
    expect(it2.start).toBeNull();
    expect(it2.end).toBeNull();
    expect(Object.keys(it2.questions).sort()).toEqual(["date", "start"]);
  });

  it("campos obrigatórios por tipo", () => {
    expect(requiredMissing({ kind: "tarefa", date: null, start: null, title: "x" })).toEqual([]);
    expect(requiredMissing({ kind: "lembrete", date: null, start: null, title: "x" })).toEqual(["date"]);
    expect(requiredMissing({ kind: "compromisso", date: "2026-12-10", start: null, title: "x" })).toEqual(["start"]);
  });
});
