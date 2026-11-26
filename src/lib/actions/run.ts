import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/(app)/action-types";
import { DbError } from "@/lib/db/errors";
import { loadPreferences } from "@/lib/db/routine";
import { DEFAULT_TIMEZONE, nowInTimezone } from "@/lib/scheduler/time";
import { SupabaseConfigError } from "@/lib/supabase/env";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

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

async function context(): Promise<ActionContext | null> {
  const db = await createClient();
  const user = await getCurrentUser(db);
  if (!user) return null;
  const timezone = (await loadPreferences(db))?.timezone ?? DEFAULT_TIMEZONE;
  const now = nowInTimezone(timezone);
  return { db, timezone, today: now.date, nowMinutes: now.minutes };
}

/** Executa uma mutação autenticada e revalida as telas em caso de sucesso. */
export async function runAction(fn: (ctx: ActionContext) => Promise<ActionResult>): Promise<ActionResult> {
  try {
    const ctx = await context();
    if (!ctx) return { ok: false, error: "Sua sessão expirou. Entre novamente." };
    const result = await fn(ctx);
    if (result.ok) revalidatePath("/", "layout");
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
