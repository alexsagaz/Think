"use server";

import { z } from "zod";
import { runAction } from "@/lib/actions/run";
import { loadItems, loadOccurrences } from "@/lib/db/day";
import { createProposal, decideProposal, saveWeekPlan, type ProposalPayload } from "@/lib/db/planning";
import { registerExecution } from "@/lib/db/day";
import { casaAreaId, loadPreferences, loadRecurring, loadRoutine } from "@/lib/db/routine";
import { energyAvailable } from "@/lib/scheduler/fit";
import { generateWeekOccurrences } from "@/lib/scheduler/occurrences";
import { proposeOccurrencePlacements, type CasaDay, type OccurrenceToPlace } from "@/lib/scheduler/place-occurrences";
import { projectDay } from "@/lib/scheduler/projection";
import { addDays, weekDates, zonedInstant } from "@/lib/scheduler/time";
import type { ActionResult } from "./action-types";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Gera a proposta da semana para as tarefas de casa (nada é gravado na agenda). */
export async function proposeWeekAction(input: { date: string }): Promise<ActionResult> {
  const parsed = z.object({ date: dateSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Semana inválida." };
  return runAction(async ({ db, timezone, today }) => {
    const week = weekDates(parsed.data.date);
    const [routine, prefs, activities, occurrences, items] = await Promise.all([
      loadRoutine(db),
      loadPreferences(db),
      loadRecurring(db),
      loadOccurrences(db, addDays(week[0]!, -7), week[6]!),
      loadItems(db, week[0]!, week[6]!, timezone),
    ]);
    const curve = prefs?.energyCurve ?? [];
    const casaId = casaAreaId(routine.areas ?? []);
    const byId = new Map(activities.map((a) => [a.id, a]));
    const placedOcc = new Set(items.filter((i) => i.occurrenceId && i.status === "planejado").map((i) => i.occurrenceId));

    // Só gera ocorrências de hoje em diante: dias que já passaram antes do planejamento não viram pendência.
    const fresh = generateWeekOccurrences(activities, week, occurrences).filter((o) => o.originalDate >= today);
    const pending = occurrences.filter(
      (o) => (o.status === "pendente" || o.status === "adiada") && !placedOcc.has(o.id) && o.plannedDate >= week[0]! && o.plannedDate <= week[6]!,
    );
    const toPlace: OccurrenceToPlace[] = [
      ...fresh.map((o) => ({ ...o })),
      ...pending.map((o) => ({ activityId: o.activityId, originalDate: o.originalDate, plannedDate: o.plannedDate })),
    ].flatMap((o) => {
      const a = byId.get(o.activityId);
      if (!a) return [];
      return [
        {
          key: `${o.activityId}|${o.originalDate}`,
          activityId: o.activityId,
          originalDate: o.originalDate,
          plannedDate: o.plannedDate,
          title: a.title,
          durationMin: a.durationMin,
          energyLevel: a.energyLevel,
          flexDays: a.targetIntervalDays ? 1 : null,
        },
      ];
    });
    if (toPlace.length === 0) return { ok: false, error: "Nada novo para planejar nesta semana: as tarefas de casa já estão geradas e encaixadas." };

    const days: CasaDay[] = week
      .filter((d) => d >= today)
      .map((date) => ({
        date,
        blocks: projectDay(routine, date)
          .items.filter((i) => casaId !== null && i.block.areaId === casaId)
          .map(({ block }) => ({
            blockId: block.id,
            start: block.start,
            end: block.end,
            energy: energyAvailable(curve, block.start, block.end),
            occupied: items
              .filter((i) => i.date === date && i.blockId === block.id && i.source !== "rotina" && i.status === "planejado")
              .map((i) => ({ start: i.start, end: i.end })),
          })),
      }));

    const { placed, unplaced } = proposeOccurrencePlacements(toPlace, days);
    const capacity = days.flatMap((d) => d.blocks).reduce((s, b) => s + (b.end - b.start) - b.occupied.reduce((x, o) => x + (o.end - o.start), 0), 0);
    const payload: ProposalPayload = {
      items: placed.map((p) => ({
        key: p.key,
        activity_id: p.activityId,
        original_date: p.originalDate,
        planned_date: p.date,
        block_id: p.blockId,
        start_at: zonedInstant(p.date, p.start, timezone).toISOString(),
        end_at: zonedInstant(p.date, p.end, timezone).toISOString(),
        title: p.title,
        start: p.start,
        end: p.end,
        duration_min: p.durationMin,
      })),
      unplaced: unplaced.map((u) => ({
        key: u.key,
        activity_id: u.activityId,
        original_date: u.originalDate,
        planned_date: u.plannedDate,
        title: u.title,
        duration_min: u.durationMin,
        reason: u.reason,
      })),
      capacity_min: capacity,
      needed_min: toPlace.reduce((s, o) => s + o.durationMin, 0),
    };
    await createProposal(db, { weekStart: week[0]!, weekEnd: week[6]!, payload });
    return { ok: true, message: "Proposta gerada. Revise e aprove." };
  });
}

export async function decideProposalAction(input: { proposalId: string; keys: string[] }): Promise<ActionResult> {
  const parsed = z.object({ proposalId: z.uuid(), keys: z.array(z.string()).max(200) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    const n = await decideProposal(db, parsed.data.proposalId, parsed.data.keys);
    return { ok: true, message: parsed.data.keys.length === 0 ? "Proposta rejeitada. Nada foi alterado na agenda." : `${n} tarefa(s) de casa encaixada(s).` };
  });
}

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

export async function markWeekReviewedAction(input: { weekStart: string }): Promise<ActionResult> {
  const parsed = z.object({ weekStart: dateSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Semana inválida." };
  return runAction(async ({ db }) => {
    await saveWeekPlan(db, { weekStart: parsed.data.weekStart, reviewed: true });
    return { ok: true, message: "Revisão concluída." };
  });
}

/** Encerrar o dia: o que ficou planejado e sem registro volta para a fila (adiado). */
export async function closeDayAction(input: { date: string }): Promise<ActionResult> {
  const parsed = z.object({ date: dateSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Data inválida." };
  return runAction(async ({ db, timezone }) => {
    const items = (await loadItems(db, parsed.data.date, parsed.data.date, timezone)).filter(
      (i) => i.status === "planejado" && (i.source === "tarefa" || i.source === "recorrencia"),
    );
    for (const i of items) await registerExecution(db, { itemId: i.id, outcome: "adiada", actualMin: null, notes: "Encerrar o dia" });
    return {
      ok: true,
      message: items.length ? `${items.length} ${items.length === 1 ? "item voltou" : "itens voltaram"} para a fila. Bom descanso.` : "Dia encerrado. Bom descanso.",
    };
  });
}
