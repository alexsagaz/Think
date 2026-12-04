import type { SupabaseClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import type { ActionResult } from "@/app/(app)/action-types";
import { DbError } from "@/lib/db/errors";
import { DEFAULT_TIMEZONE, nowInTimezone } from "@/lib/scheduler/time";
import { SupabaseConfigError } from "@/lib/supabase/env";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { timed } from "@/lib/perf/timing";

export interface ActionContext {
  db: SupabaseClient;
  timezone: string;
  today: string;
  nowMinutes: number;
}

function errorMessage(error: unknown): string {
  if (error instanceof DbError || error instanceof SupabaseConfigError) {
    console.error(error.name, error.message, error instanceof DbError ? error.cause : "");
    return error.message;
  }
  console.error(error);
  return "Erro inesperado. Tente novamente.";
}

/** Contexto da ação, sem consultas ao banco (decisão 53). */
async function context(): Promise<ActionContext | null> {
  const db = await createClient();
  const user = await getCurrentUser(db);
  if (!user) return null;
  const timezone = DEFAULT_TIMEZONE;
  const now = nowInTimezone(timezone);
  return { db, timezone, today: now.date, nowMinutes: now.minutes };
}

/**
 * Executa uma mutação autenticada. Em caso de sucesso, `refresh()` atualiza só
 * a tela atual (antes, `revalidatePath("/", "layout")` invalidava o app inteiro).
 * A tela já mostrou a mudança de forma otimista; o refresh só confirma.
 * `R` permite devolver dados extras no sucesso (ex.: o id de uma nota criada).
 */
export async function runAction<R extends ActionResult = ActionResult>(
  fn: (ctx: ActionContext) => Promise<R>,
  label = "acao",
  options: { refresh?: boolean } = {},
): Promise<R | { ok: false; error: string }> {
  try {
    const ctx = await context();
    if (!ctx) return { ok: false, error: "Sua sessão expirou. Entre novamente." };
    const result = await timed(`acao:${label}`, () => fn(ctx));
    // O salvamento automático das notas não precisa redesenhar a tela a cada pausa.
    if (result.ok && options.refresh !== false) refresh();
    return result;
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/** Executa uma leitura autenticada que devolve dados para um componente de cliente. */
export async function runQuery<T>(fn: (ctx: ActionContext) => Promise<T>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const ctx = await context();
    if (!ctx) return { ok: false, error: "Sua sessão expirou. Entre novamente." };
    return { ok: true, data: await fn(ctx) };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
