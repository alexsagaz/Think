"use server";

import { z } from "zod";
import { runAction } from "@/lib/actions/run";
import { mergeArea, saveMonthPlan, saveScore, setAreaParent } from "@/lib/db/life";
import { isoWeekday } from "@/lib/scheduler/time";
import type { ActionResult } from "./action-types";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const optNote = z.string().trim().max(1000, "Use até 1000 caracteres.").nullable().optional();

function invalid(error: z.ZodError): ActionResult {
  return { ok: false, error: error.issues[0]?.message ?? "Pedido inválido." };
}

/** Nota de 1 a 10 de uma área na semana (segunda) ou no mês (dia 1). `score: null` apaga. */
export async function saveScoreAction(input: {
  areaId: string;
  period: "semana" | "mes";
  periodStart: string;
  score: number | null;
  note?: string | null;
}): Promise<ActionResult> {
  const parsed = z
    .object({
      areaId: z.uuid(),
      period: z.enum(["semana", "mes"]),
      periodStart: isoDate,
      score: z.number().int().min(1).max(10).nullable(),
      note: optNote,
    })
    .refine((v) => (v.period === "semana" ? isoWeekday(v.periodStart) === 1 : v.periodStart.endsWith("-01")), "Período inválido.")
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(
    async ({ db }) => {
      await saveScore(db, { ...parsed.data, note: parsed.data.note || null });
      return { ok: true };
    },
    "nota-area",
    { refresh: false },
  );
}

export async function saveMonthPlanAction(input: {
  monthStart: string;
  focusAreaIds: string[];
  focusProjectIds: string[];
  note?: string | null;
}): Promise<ActionResult> {
  const parsed = z
    .object({
      monthStart: isoDate.refine((d) => d.endsWith("-01"), "Mês inválido."),
      focusAreaIds: z.array(z.uuid()).max(3, "Escolha até 3 áreas."),
      focusProjectIds: z.array(z.uuid()).max(3, "Escolha até 3 projetos."),
      note: optNote,
    })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await saveMonthPlan(db, { ...parsed.data, note: parsed.data.note || null });
    return { ok: true, message: "Plano do mês salvo." };
  }, "plano-mes");
}

export async function mergeAreaAction(input: { originId: string; targetId: string }): Promise<ActionResult> {
  const parsed = z.object({ originId: z.uuid(), targetId: z.uuid() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (parsed.data.originId === parsed.data.targetId) return { ok: false, error: "Escolha outra área para mesclar." };
  return runAction(async ({ db }) => {
    const n = await mergeArea(db, parsed.data.originId, parsed.data.targetId);
    return { ok: true, message: n === 1 ? "Áreas mescladas: 1 item mudou de área." : `Áreas mescladas: ${n} itens mudaram de área.` };
  }, "mesclar-area");
}

export async function setAreaParentAction(input: { id: string; parentId: string | null }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid(), parentId: z.uuid().nullable() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (parsed.data.parentId === parsed.data.id) return { ok: false, error: "Uma área não pode ser mãe dela mesma." };
  return runAction(async ({ db }) => {
    await setAreaParent(db, parsed.data.id, parsed.data.parentId);
    return { ok: true, message: parsed.data.parentId ? "Virou subárea." : "Voltou a ser área principal." };
  }, "area-mae");
}
