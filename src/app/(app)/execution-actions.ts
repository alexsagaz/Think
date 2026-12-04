"use server";

import { z } from "zod";
import { runAction } from "@/lib/actions/run";
import {
  addInterruption,
  discardFocusSession,
  discardFreeBlock,
  finishFreeBlock,
  MAX_BLOCK_TASKS,
  setBlockDone,
  startFreeBlock,
  finishFocusSession,
  saveTaskSteps,
  startFocusSession,
  stepsSchema,
  type Step,
} from "@/lib/db/execution";
import { MAX_FOCUS_MIN } from "@/lib/scheduler/pomodoro";
import type { ActionResult } from "./action-types";

const invalid = (error: z.ZodError): ActionResult => ({ ok: false, error: error.issues[0]?.message ?? "Pedido inválido." });

export async function startFocusAction(input: { taskId: string; plannedMin: number }): Promise<ActionResult> {
  const parsed = z
    .object({ taskId: z.uuid(), plannedMin: z.number().int().min(1, "Foco de pelo menos 1 minuto.").max(MAX_FOCUS_MIN, `Foco de no máximo ${MAX_FOCUS_MIN} minutos.`) })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await startFocusSession(db, parsed.data.taskId, parsed.data.plannedMin);
    return { ok: true };
  }, "iniciar_foco");
}

export async function addInterruptionAction(input: { sessionId: string; note: string }): Promise<ActionResult> {
  const parsed = z.object({ sessionId: z.uuid(), note: z.string().trim().min(1, "Escreva a interrupção.").max(200, "No máximo 200 caracteres.") }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await addInterruption(db, parsed.data.sessionId, parsed.data.note);
    return { ok: true };
  }, "interrupcao");
}

export async function finishFocusAction(input: { sessionId: string; notes: string; conclude: boolean }): Promise<ActionResult> {
  const parsed = z.object({ sessionId: z.uuid(), notes: z.string().max(1000, "Anotações com no máximo 1000 caracteres."), conclude: z.boolean() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    const minutes = await finishFocusSession(db, parsed.data.sessionId, parsed.data.notes.trim() || null, parsed.data.conclude);
    const tempo = `${minutes} min registrado${minutes === 1 ? "" : "s"}`;
    return { ok: true, message: parsed.data.conclude ? `Sessão encerrada e tarefa concluída (${tempo}).` : `Sessão encerrada (${tempo}).` };
  }, "encerrar_foco");
}

export async function discardFocusAction(input: { sessionId: string }): Promise<ActionResult> {
  const parsed = z.object({ sessionId: z.uuid() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await discardFocusSession(db, parsed.data.sessionId);
    return { ok: true, message: "Sessão descartada (não conta tempo)." };
  }, "descartar_foco");
}

export async function saveStepsAction(input: { taskId: string; steps: Step[] }): Promise<ActionResult> {
  const parsed = z.object({ taskId: z.uuid(), steps: stepsSchema }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await saveTaskSteps(db, parsed.data.taskId, parsed.data.steps);
    return { ok: true };
  }, "subpassos");
}

// ---------- Bloco livre (decisão 77) ----------

export async function startBlockAction(input: { taskIds: string[] }): Promise<ActionResult> {
  const parsed = z
    .object({ taskIds: z.array(z.uuid()).min(1, "Escolha pelo menos uma tarefa.").max(MAX_BLOCK_TASKS, `No máximo ${MAX_BLOCK_TASKS} tarefas por bloco.`) })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await startFreeBlock(db, parsed.data.taskIds);
    return { ok: true };
  }, "iniciar_bloco");
}

export async function setBlockDoneAction(input: { blockId: string; doneIds: string[] }): Promise<ActionResult> {
  const parsed = z.object({ blockId: z.uuid(), doneIds: z.array(z.uuid()).max(MAX_BLOCK_TASKS) }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(
    async ({ db }) => {
      await setBlockDone(db, parsed.data.blockId, [...new Set(parsed.data.doneIds)]);
      return { ok: true };
    },
    "marcar_bloco",
    { refresh: false },
  );
}

export async function finishBlockAction(input: { blockId: string; notes: string }): Promise<ActionResult> {
  const parsed = z.object({ blockId: z.uuid(), notes: z.string().max(1000, "Anotações com no máximo 1000 caracteres.") }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    const minutes = await finishFreeBlock(db, parsed.data.blockId, parsed.data.notes.trim() || null);
    return { ok: true, message: `Bem-vinda de volta! Bloco de ${minutes} min registrado.` };
  }, "encerrar_bloco");
}

export async function discardBlockAction(input: { blockId: string }): Promise<ActionResult> {
  const parsed = z.object({ blockId: z.uuid() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await discardFreeBlock(db, parsed.data.blockId);
    return { ok: true, message: "Bloco descartado (não conta tempo)." };
  }, "descartar_bloco");
}
