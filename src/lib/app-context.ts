import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { cache } from "react";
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
    };

/**
 * Contexto da requisição (memoizado por requisição): cliente e usuária.
 *
 * Não faz nenhuma consulta ao banco (decisão 53):
 * - a sessão é verificada localmente (`getClaims`);
 * - o fuso é sempre `America/Sao_Paulo` (CLAUDE.md);
 * - a rotina-base é garantida por `loadRoutine` só quando estiver vazia.
 */
export const getAppContext = cache(async (): Promise<AppContext> => {
  await connection(); // sempre renderizado por requisição
  if (!getSupabaseEnv()) return { status: "unconfigured" };
  const db = await createClient();
  const user = await getCurrentUser(db);
  if (!user) return { status: "anonymous" };
  return { status: "ok", db, user, timezone: DEFAULT_TIMEZONE };
});
