import type { PostgrestError } from "@supabase/supabase-js";

/** Erro de acesso a dados com mensagem pronta para a interface (pt-BR). */
export class DbError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "DbError";
  }
}

/** Converte um erro do PostgREST/Postgres numa mensagem objetiva em pt-BR. */
export function toDbError(action: string, error: PostgrestError): DbError {
  // P0001: exceções levantadas pelas nossas funções SQL (mensagens já em pt-BR).
  if (error.code === "P0001") return new DbError(error.message, error);
  // Restrições levantadas à mão nas nossas funções (mensagem em pt-BR, sem "violates").
  if ((error.code === "23514" || error.code === "P0002") && !/violates|viola/i.test(error.message)) return new DbError(error.message, error);
  if (error.code === "23514") return new DbError(`${action}: algum valor está fora do permitido.`, error);
  if (error.code === "23505") return new DbError(`${action}: já existe um registro igual.`, error);
  if (error.code === "23503") return new DbError(`${action}: referência inválida (registro relacionado não existe).`, error);
  if (error.code === "42501") return new DbError(`${action}: sem permissão para este registro.`, error);
  return new DbError(`${action}: erro no banco (${error.code || "desconhecido"}).`, error);
}
