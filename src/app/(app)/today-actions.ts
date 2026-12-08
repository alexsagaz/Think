"use server";

import { z } from "zod";
import { runAction } from "@/lib/actions/run";
import {
  addAppointment,
  createPlannedTask,
  deleteAppointment,
  deleteHabit,
  markHouse,
  planTask,
  saveCapacitySettings,
  saveHabit,
  saveRecurring,
  setHouseTime,
  setRecurringActive,
  setDayCapacity,
  setHabitActive,
  setHabitCheck,
} from "@/lib/db/flex";
import { CAPACITY_LEVELS, CAPACITY_LABEL } from "@/lib/scheduler/flex";
import { addDays, formatHHMM, parseHHMM } from "@/lib/scheduler/time";
import type { ActionResult } from "./action-types";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido.");

function invalid(error: z.ZodError): ActionResult {
  return { ok: false, error: error.issues[0]?.message ?? "Pedido inválido." };
}

export async function setDayCapacityAction(input: { date: string; level: string }): Promise<ActionResult> {
  const parsed = z.object({ date: isoDate, level: z.enum(CAPACITY_LEVELS) }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await setDayCapacity(db, parsed.data.date, parsed.data.level);
    return { ok: true, message: `Dia ${CAPACITY_LABEL[parsed.data.level].toLowerCase()}.` };
  }, "capacidade-dia");
}

/** Põe uma tarefa no plano de um dia (ou tira, com `date: null`). */
export async function planTaskAction(input: { taskId: string; date: string | null; time?: string | null }): Promise<ActionResult> {
  const parsed = z.object({ taskId: z.uuid(), date: isoDate.nullable(), time: hhmm.nullable().optional() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { taskId, date, time } = parsed.data;
  return runAction(async ({ db, today }) => {
    await planTask(db, taskId, date, time ?? null);
    const msg =
      date === null ? "Voltou para a fila." : date === today ? "No plano de hoje." : date === addDays(today, 1) ? "No plano de amanhã." : "Planejada.";
    return { ok: true, message: msg };
  }, "planejar-tarefa");
}

/** Cria uma tarefa direto no plano de um dia. */
export async function quickPlanAction(input: { title: string; date: string; estimatedMin?: number | null; areaId?: string | null }): Promise<ActionResult> {
  const parsed = z
    .object({
      title: z.string().trim().min(1, "Escreva a tarefa.").max(200, "Use até 200 caracteres."),
      date: isoDate,
      estimatedMin: z.number().int().min(1).max(1440).nullable().optional(),
      areaId: z.uuid().nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await createPlannedTask(db, { title: parsed.data.title, date: parsed.data.date, estimatedMin: parsed.data.estimatedMin ?? null, areaId: parsed.data.areaId ?? null });
    return { ok: true, message: "Tarefa criada no plano." };
  }, "tarefa-no-plano");
}

export async function toggleHabitAction(input: { habitId: string; date: string; done: boolean }): Promise<ActionResult> {
  const parsed = z.object({ habitId: z.uuid(), date: isoDate, done: z.boolean() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await setHabitCheck(db, parsed.data.habitId, parsed.data.date, parsed.data.done);
    return { ok: true };
  }, "habito");
}

export async function markHouseAction(input: { activityId: string; dueDate: string; status: "concluida" | "cancelada" | "pendente" }): Promise<ActionResult> {
  const parsed = z.object({ activityId: z.uuid(), dueDate: isoDate, status: z.enum(["concluida", "cancelada", "pendente"]) }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db, today }) => {
    await markHouse(db, { ...parsed.data, today });
    return { ok: true, message: parsed.data.status === "cancelada" ? "Pulada desta vez." : undefined };
  }, "casa");
}

export async function addAppointmentAction(input: { title: string; date: string; start: string; end: string; notes?: string | null }): Promise<ActionResult> {
  const parsed = z
    .object({
      title: z.string().trim().min(1, "Dê um nome ao compromisso.").max(200),
      date: isoDate,
      start: hhmm,
      end: hhmm,
      notes: z.string().trim().max(1000).nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const start = parseHHMM(parsed.data.start);
  const end = parseHHMM(parsed.data.end);
  if (end <= start) return { ok: false, error: "O fim precisa ser depois do início." };
  return runAction(async ({ db, timezone }) => {
    await addAppointment(db, { title: parsed.data.title, date: parsed.data.date, start, end, notes: parsed.data.notes || null, timezone });
    return { ok: true, message: `Compromisso às ${formatHHMM(start)} salvo.` };
  }, "compromisso");
}

export async function deleteAppointmentAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await deleteAppointment(db, parsed.data.id);
    return { ok: true, message: "Compromisso excluído." };
  }, "compromisso-excluir");
}

// ---------- Configuração (Rotinas) ----------

export async function saveCapacitySettingsAction(input: { leveMin: number; normalMin: number; cheioMin: number; defaultLevel: string }): Promise<ActionResult> {
  const minutes = z.number().int().min(0, "Use 0 ou mais.").max(960, "Use até 16 h.");
  const parsed = z
    .object({ leveMin: minutes, normalMin: minutes, cheioMin: minutes, defaultLevel: z.enum(CAPACITY_LEVELS) })
    .refine((s) => s.leveMin <= s.normalMin && s.normalMin <= s.cheioMin, "Leve ≤ normal ≤ cheio.")
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await saveCapacitySettings(db, parsed.data);
    return { ok: true, message: "Capacidade salva." };
  }, "capacidade");
}

/** "HH:MM" opcional (decisão 78). */
const optionalTime = hhmm.nullable();

export async function saveHabitAction(input: { id?: string; title: string; targetPerWeek: number; areaId: string | null; preferredTime: string | null }): Promise<ActionResult> {
  const parsed = z
    .object({
      id: z.uuid().optional(),
      title: z.string().trim().min(1, "Dê um nome ao hábito.").max(80, "Use até 80 caracteres."),
      targetPerWeek: z.number().int().min(1, "Meta de 1 a 7 vezes.").max(7, "Meta de 1 a 7 vezes."),
      areaId: z.uuid().nullable(),
      preferredTime: optionalTime,
    })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await saveHabit(db, parsed.data);
    return { ok: true, message: parsed.data.id ? "Hábito salvo." : "Hábito criado." };
  }, "habito-salvar");
}

export async function setHabitActiveAction(input: { id: string; active: boolean }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid(), active: z.boolean() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await setHabitActive(db, parsed.data.id, parsed.data.active);
    return { ok: true, message: parsed.data.active ? "Hábito ativado." : "Hábito pausado." };
  }, "habito-ativo");
}

export async function deleteHabitAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await deleteHabit(db, parsed.data.id);
    return { ok: true, message: "Hábito excluído." };
  }, "habito-excluir");
}

export async function saveRecurringAction(input: {
  id?: string;
  title: string;
  weekdays: number[];
  durationMin: number;
  areaId: string | null;
  kind: "casa" | "cuidado";
  preferredTime: string | null;
}): Promise<ActionResult> {
  const parsed = z
    .object({
      id: z.uuid().optional(),
      title: z.string().trim().min(1, "Dê um nome à tarefa.").max(120, "Use até 120 caracteres."),
      weekdays: z.array(z.number().int().min(1).max(7)).max(7),
      durationMin: z.number().int().min(1, "Duração de 1 a 600 min.").max(600, "Duração de 1 a 600 min."),
      areaId: z.uuid().nullable(),
      kind: z.enum(["casa", "cuidado"]),
      preferredTime: optionalTime,
    })
    .safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const weekdays = [...new Set(parsed.data.weekdays)].sort();
  return runAction(async ({ db }) => {
    await saveRecurring(db, { ...parsed.data, weekdays });
    const nome = parsed.data.kind === "cuidado" ? "Cuidado" : "Tarefa de casa";
    return { ok: true, message: parsed.data.id ? `${nome} salvo.` : `${nome} criado.` };
  }, "casa-salvar");
}

/** Horário só de hoje para um item de casa ou cuidado (`null` volta ao padrão). */
export async function setHouseTimeAction(input: { activityId: string; dueDate: string; time: string | null }): Promise<ActionResult> {
  const parsed = z.object({ activityId: z.uuid(), dueDate: isoDate, time: optionalTime }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await setHouseTime(db, parsed.data);
    return { ok: true };
  }, "casa-horario");
}

export async function setRecurringActiveAction(input: { id: string; active: boolean }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid(), active: z.boolean() }).safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return runAction(async ({ db }) => {
    await setRecurringActive(db, parsed.data.id, parsed.data.active);
    return { ok: true, message: parsed.data.active ? "Ativada." : "Pausada." };
  }, "casa-ativo");
}
