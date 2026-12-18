/**
 * Chamada REST ao Gemini, sem acesso a variáveis de ambiente (testável com
 * `fetch` falso). Endpoint: POST /v1beta/models/{modelo}:generateContent.
 */
import { AI_MESSAGES, AiError, type AiProvider, type JsonRequest } from "./provider";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 25_000;
/** Espera antes de repetir quando o Google responde 503/500 (alta demanda é comum). */
const RETRY_DELAY_MS = 1_500;

interface Options {
  apiKey: string;
  model?: string;
  fetch?: typeof fetch;
  /** Espera entre tentativas (os testes usam 0). */
  retryDelayMs?: number;
}

function body(req: JsonRequest, withSchema: boolean) {
  return {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: [{ role: "user", parts: [{ text: req.user }] }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
      ...(withSchema ? { responseJsonSchema: req.schema } : {}),
    },
  };
}

function errorFor(status: number, detail: string): AiError {
  if (status === 429) return new AiError("cota", AI_MESSAGES.cota, detail);
  if (status === 401 || status === 403) return new AiError("chave", AI_MESSAGES.chave, detail);
  if (status === 400 && /api key/i.test(detail)) return new AiError("chave", AI_MESSAGES.chave, detail);
  if (status === 503 || status === 500) return new AiError("ocupada", AI_MESSAGES.ocupada, `${status} ${detail}`);
  return new AiError("rede", AI_MESSAGES.rede, `${status} ${detail}`);
}

/** Texto do primeiro candidato. */
function candidateText(json: unknown): string {
  const parts = (json as { candidates?: { content?: { parts?: { text?: string }[] } }[] })?.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p) => p.text ?? "").join("");
}

/** JSON da resposta; tolera cercas de código ```json. */
export function parseJsonText(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(t);
  } catch (e) {
    throw new AiError("resposta", AI_MESSAGES.resposta, e);
  }
}

export function createGeminiProvider({ apiKey, model = DEFAULT_GEMINI_MODEL, fetch: f = fetch, retryDelayMs = RETRY_DELAY_MS }: Options): AiProvider {
  const once = async (req: JsonRequest, withSchema: boolean): Promise<Response> => {
    try {
      return await f(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body(req, withSchema)),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      // Passou do tempo: quase sempre é o Google sobrecarregado (teste real de 08/12).
      if ((e as Error)?.name === "TimeoutError") throw new AiError("ocupada", AI_MESSAGES.ocupada, e);
      throw new AiError("rede", AI_MESSAGES.rede, e);
    }
  };
  // Uma nova tentativa quando o Google está sobrecarregado.
  const call = async (req: JsonRequest, withSchema: boolean): Promise<Response> => {
    const res = await once(req, withSchema);
    if (res.status !== 503 && res.status !== 500) return res;
    await new Promise((r) => setTimeout(r, retryDelayMs));
    return once(req, withSchema);
  };

  return {
    name: `gemini:${model}`,
    async generateJson(req) {
      let res = await call(req, true);
      if (res.status === 400) {
        const detail = await res.text();
        // Se o modelo não aceitar o schema, tenta de novo só com JSON (o zod valida depois).
        if (!/responseJsonSchema|response_json_schema|schema/i.test(detail)) throw errorFor(400, detail);
        res = await call(req, false);
      }
      if (!res.ok) throw errorFor(res.status, await res.text().catch(() => ""));
      const text = candidateText(await res.json().catch(() => null));
      if (!text) throw new AiError("resposta", AI_MESSAGES.resposta, "resposta vazia");
      return parseJsonText(text);
    },
  };
}
