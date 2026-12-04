"use server";

import { z } from "zod";
import { runAction } from "@/lib/actions/run";
import { saveWeekPlan } from "@/lib/db/planning";
import type { ActionResult } from "./action-types";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// A proposta de casa por blocos, a revisão em 4 passos e o "Encerrar o dia" saíram com a
// rotina por capacidade (decisões 70 e 72). Casa aparece no Hoje quando vence, e o que
// fica para trás vai para "Para decidir".

export async function saveWeekFocusAction(input: {
  weekStart: string;
  focusProjectIds: string[];
  focusAreaIds: string[];
  note?: string | null;
}): Promise<ActionResult> {
  const parsed = z
    .object({
      weekStart: dateSchema,
      focusProjectIds: z.array(z.uuid()).max(10),
      focusAreaIds: z.array(z.uuid()).max(20),
      note: z.string().trim().max(1000).nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  return runAction(async ({ db }) => {
    await saveWeekPlan(db, { ...parsed.data, note: parsed.data.note || null });
    return { ok: true, message: "Foco da semana salvo." };
  });
}
