/** Provedor Gemini (API do Google AI Studio), via REST, sem SDK (decisão 82). Só no servidor: lê a chave do ambiente. */
import { AI_MESSAGES, AiError, type AiProvider, type JsonRequest } from "./provider";
import { createGeminiProvider } from "./gemini-core";

export { createGeminiProvider };

/** Provedor configurado pelas variáveis do servidor, ou `null` sem chave. */
export function geminiFromEnv(): AiProvider | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  return createGeminiProvider({ apiKey: key, model: process.env.GEMINI_MODEL?.trim() || undefined });
}

/** Provedor obrigatório: sem chave, erro claro. */
export function requireAi(): AiProvider {
  const p = geminiFromEnv();
  if (!p) throw new AiError("nao_configurada", AI_MESSAGES.nao_configurada);
  return p;
}

export type { JsonRequest };
