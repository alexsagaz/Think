import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { cache } from "react";
import { DbError } from "@/lib/db/errors";
import { ensureRotinaBase, loadPreferences } from "@/lib/db/routine";
import { DEFAULT_TIMEZONE } from "@/lib/scheduler/time";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export type AppContext =
  | { status: "unconfigured" }
  | { status: "anonymous" }
  | {
      status: "ok";
      db: SupabaseClient;
      user: { id: string; email: string | null };
      timezone: string;
      setupError: string | null;
    };

/**
 * Contexto da requisição (memoizado por requisição): cliente, usuária e
 * garantia de que a rotina-base existe antes de qualquer página carregar dados.
 */
export const getAppContext = cache(async (): Promise<AppContext> => {
  await connection(); // sempre renderizado por requisição
  if (!getSupabaseEnv()) return { status: "unconfigured" };
  const db = await createClient();
  const user = await getCurrentUser(db);
  if (!user) return { status: "anonymous" };

  let setupError: string | null = null;
  let timezone = DEFAULT_TIMEZONE;
  try {
    await ensureRotinaBase(db);
    timezone = (await loadPreferences(db))?.timezone ?? DEFAULT_TIMEZONE;
  } catch (error) {
    console.error(error);
    setupError = error instanceof DbError ? error.message : "Não foi possível preparar a rotina-base.";
  }
  return { status: "ok", db, user, timezone, setupError };
});
