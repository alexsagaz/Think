/** Registro de humor: um por dia (decisão 76). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DbError, toDbError } from "./errors";

export const MOOD_LEVELS = [1, 2, 3, 4, 5] as const;
export type MoodLevel = (typeof MOOD_LEVELS)[number];
export const MOOD_LABEL: Record<MoodLevel, string> = { 1: "pesado", 2: "cansativo", 3: "ok", 4: "bom", 5: "ótimo" };

export interface MoodLog {
  date: string;
  mood: MoodLevel;
  note: string | null;
}

const row = z
  .object({ date: z.string(), mood: z.number().int().min(1).max(5), note: z.string().nullable() })
  .transform((r): MoodLog => ({ date: r.date, mood: r.mood as MoodLevel, note: r.note }));

export async function loadMoods(db: SupabaseClient, from: string, to: string): Promise<Map<string, MoodLog>> {
  const { data, error } = await db.from("mood_logs").select("date, mood, note").gte("date", from).lte("date", to);
  if (error) throw toDbError("Carregar humor", error);
  const r = z.array(row).safeParse(data ?? []);
  if (!r.success) throw new DbError("Carregar humor: resposta do banco em formato inesperado.", r.error);
  return new Map(r.data.map((m) => [m.date, m]));
}

/** Grava o humor do dia (escolher de novo troca). `note` undefined mantém a nota que já existia. */
export async function saveMood(db: SupabaseClient, date: string, mood: MoodLevel, note?: string | null): Promise<void> {
  const values: Record<string, unknown> = { date, mood };
  if (note !== undefined) values.note = note;
  const { error } = await db.from("mood_logs").upsert(values, { onConflict: "user_id,date" });
  if (error) throw toDbError("Salvar humor", error);
}

export async function clearMood(db: SupabaseClient, date: string): Promise<void> {
  const { error } = await db.from("mood_logs").delete().eq("date", date);
  if (error) throw toDbError("Apagar humor", error);
}
