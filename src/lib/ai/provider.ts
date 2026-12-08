/**
 * Camada de IA (decisão 82): interface agnóstica de provedor. As regras de cada
 * recurso (completar tarefa, organizar captura) só conhecem `AiProvider`.
 * Toda resposta é validada com zod por quem chama.
 */
import { z } from "zod";

export interface JsonRequest {
  /** Instruções fixas do recurso. */
  system: string;
  /** Pedido da vez (texto da usuária e contexto mínimo). */
  user: string;
  /** JSON Schema da resposta esperada. */
  schema: Record<string, unknown>;
}

export interface AiProvider {
  readonly name: string;
  generateJson(req: JsonRequest): Promise<unknown>;
}

export type AiErrorKind = "nao_configurada" | "cota" | "ocupada" | "chave" | "rede" | "resposta";

/** Erro da IA com mensagem pronta para a interface (pt-BR). */
export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "AiError";
  }
}

export const AI_MESSAGES: Record<AiErrorKind, string> = {
  nao_configurada: "A IA ainda não está configurada (falta a chave do Gemini no servidor).",
  cota: "A cota da IA acabou por agora. Tente mais tarde ou preencha à mão.",
  ocupada: "A IA do Google está sobrecarregada agora. Tente de novo em um minuto ou preencha à mão.",
  chave: "A chave da IA foi recusada. Confira a GEMINI_API_KEY no servidor.",
  rede: "Não consegui falar com a IA agora. Tente de novo em instantes.",
  resposta: "A IA respondeu num formato inesperado. Tente de novo ou preencha à mão.",
};

// Limites (tamanho, mínimo, máximo) ficam só no zod: no schema enviado eles deixam o Gemini recusar
// com "too many states" (teste real de 08/12).
const ALLOWED_KEYS = new Set(["type", "properties", "required", "items", "enum", "anyOf", "description", "additionalProperties"]);

/** Converte um schema zod em JSON Schema só com as palavras que a API aceita. */
export function toProviderSchema(schema: z.ZodType): Record<string, unknown> {
  const clean = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(clean);
    if (!node || typeof node !== "object") return node;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (!ALLOWED_KEYS.has(k)) continue;
      out[k] = k === "properties" ? Object.fromEntries(Object.entries(v as object).map(([pk, pv]) => [pk, clean(pv)])) : clean(v);
    }
    return out;
  };
  return clean(z.toJSONSchema(schema)) as Record<string, unknown>;
}

/** Pede JSON ao provedor e valida com o schema; erro de formato vira `AiError("resposta")`. */
export async function askJson<T extends z.ZodType>(
  provider: AiProvider,
  system: string,
  user: string,
  schema: T,
  /** Ajuste antes da validação (ex.: lista solta vira `{ items }`). */
  normalize: (raw: unknown) => unknown = (raw) => raw,
): Promise<z.output<T>> {
  const raw = await provider.generateJson({ system, user, schema: toProviderSchema(schema) });
  const parsed = schema.safeParse(normalize(raw));
  if (!parsed.success) throw new AiError("resposta", AI_MESSAGES.resposta, parsed.error);
  return parsed.data;
}
