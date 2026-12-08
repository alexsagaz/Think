"use server";

import { z } from "zod";
import { runAction, runQuery } from "@/lib/actions/run";
import { clearMood, MOOD_LEVELS, saveMood, type MoodLevel } from "@/lib/db/mood";
import { search, type SearchHit } from "@/lib/db/search";
import type { ActionResult } from "./action-types";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

/** Humor do dia (decisão 76). Vale para hoje e dias passados; o futuro não. */
export async function saveMoodAction(input: { date: string; mood: number; note?: string | null }): Promise<ActionResult> {
  const p = z
    .object({
      date,
      mood: z.number().int().refine((m): m is MoodLevel => (MOOD_LEVELS as readonly number[]).includes(m), "Humor inválido."),
      note: z
        .string()
        .trim()
        .max(1000, "Nota com até 1000 caracteres.")
        .nullable()
        .optional()
        .transform((v) => (v === undefined ? undefined : v || null)),
    })
    .safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Dados inválidos." };
  return runAction(async ({ db, today }) => {
    if (p.data.date > today) return { ok: false, error: "Só dá para registrar até hoje." };
    await saveMood(db, p.data.date, p.data.mood as MoodLevel, p.data.note);
    return { ok: true };
  }, "humor:salvar");
}

export async function clearMoodAction(input: { date: string }): Promise<ActionResult> {
  const p = z.object({ date }).safeParse(input);
  if (!p.success) return { ok: false, error: "Data inválida." };
  return runAction(async ({ db }) => {
    await clearMood(db, p.data.date);
    return { ok: true, message: "Registro apagado." };
  }, "humor:apagar");
}

/** Busca da janela Ctrl/Cmd+K: só lê, não muda nada. */
export async function searchAction(input: { text: string }): Promise<{ ok: true; data: SearchHit[] } | { ok: false; error: string }> {
  const p = z.object({ text: z.string().max(200) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Busca longa demais." };
  if (!p.data.text.trim()) return { ok: true, data: [] };
  return runQuery(({ db }) => search(db, p.data.text, 20));
}
