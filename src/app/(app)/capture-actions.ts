"use server";

import { z } from "zod";
import { runAction } from "@/lib/actions/run";
import {
  addIdea,
  addInbox,
  addReminder,
  addShopping,
  clearBoughtShopping,
  createArea,
  createProject,
  deleteReminder,
  setIdeaStatus,
  setReminderDone,
  setShoppingDone,
  triage,
  updateArea,
  updateProject,
} from "@/lib/db/capture";
import { PROJECT_STATUSES } from "@/lib/db/schemas";
import { AREA_COLORS } from "@/lib/scheduler/types";
import type { ActionResult } from "./action-types";

const text = (max: number) => z.string().trim().min(1, "Escreva algo.").max(max);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const time = z
  .string()
  .regex(/^\d{2}:\d{2}$/)
  .nullable()
  .optional()
  .transform((v) => v ?? null);

function first(e: z.ZodError) {
  return e.issues[0]?.message ?? "Dados inválidos.";
}

export async function addInboxAction(input: { text: string }): Promise<ActionResult> {
  const p = z.object({ text: text(1000) }).safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  return runAction(async ({ db }) => {
    await addInbox(db, p.data.text);
    return { ok: true, message: "Guardado na Caixa de entrada." };
  });
}

import { triageSchema, type TriageInput } from "@/lib/capture/triage";

const TRIAGE_MSG: Record<string, string> = {
  descartar: "Descartado.",
  compra: "Foi para a lista de compras.",
  ideia: "Guardado nas ideias.",
  lembrete: "Lembrete criado.",
  tarefa: "Virou tarefa.",
  projeto: "Projeto criado.",
};

export async function triageAction(input: TriageInput): Promise<ActionResult> {
  const p = triageSchema.safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  const v = p.data;
  return runAction(async ({ db }) => {
    const data: Record<string, unknown> = {};
    if ("title" in v && v.title) data.title = v.title;
    if (v.type === "ideia") data.area_id = v.areaId;
    if (v.type === "lembrete") Object.assign(data, { remind_on: v.remindOn, remind_at: v.remindAt });
    if (v.type === "tarefa")
      Object.assign(data, { area_id: v.areaId, project_id: v.projectId, estimated_min: v.estimatedMin, energy_level: v.energyLevel, deadline: v.deadline });
    if (v.type === "projeto") Object.assign(data, { area_id: v.areaId, goal: v.goal, steps: v.steps.filter(Boolean) });
    await triage(db, v.itemId, v.type, data);
    return { ok: true, message: TRIAGE_MSG[v.type] };
  });
}

export async function createProjectAction(input: { name: string; areaId: string | null; goal?: string | null; steps: string[] }): Promise<ActionResult> {
  const p = z
    .object({ name: text(80), areaId: z.uuid().nullable(), goal: optText(500), steps: z.array(z.string().trim().max(200)).max(10) })
    .safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  return runAction(async ({ db }) => {
    await createProject(db, { name: p.data.name, areaId: p.data.areaId, goal: p.data.goal, steps: p.data.steps.filter(Boolean) });
    return { ok: true, message: "Projeto criado." };
  });
}

export async function updateProjectAction(input: {
  id: string;
  name: string;
  areaId: string | null;
  goal?: string | null;
  notes?: string | null;
  status: string;
}): Promise<ActionResult> {
  const p = z
    .object({ id: z.uuid(), name: text(80), areaId: z.uuid().nullable(), goal: optText(500), notes: optText(4000), status: z.enum(PROJECT_STATUSES) })
    .safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  return runAction(async ({ db }) => {
    await updateProject(db, p.data.id, p.data);
    return { ok: true, message: "Projeto salvo." };
  });
}

export async function addIdeaAction(input: { title: string; areaId: string | null; notes?: string | null }): Promise<ActionResult> {
  const p = z.object({ title: text(300), areaId: z.uuid().nullable(), notes: optText(4000) }).safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  return runAction(async ({ db }) => {
    await addIdea(db, p.data);
    return { ok: true, message: "Ideia guardada." };
  });
}

export async function setIdeaStatusAction(input: { id: string; status: "virou_tarefa" | "virou_projeto" | "arquivada" }): Promise<ActionResult> {
  const p = z.object({ id: z.uuid(), status: z.enum(["virou_tarefa", "virou_projeto", "arquivada"]) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await setIdeaStatus(db, p.data.id, p.data.status);
    return { ok: true, message: p.data.status === "arquivada" ? "Ideia arquivada." : "Ideia atualizada." };
  });
}

export async function addShoppingAction(input: { title: string }): Promise<ActionResult> {
  const p = z.object({ title: text(200) }).safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  return runAction(async ({ db }) => {
    await addShopping(db, p.data.title);
    return { ok: true, message: "Adicionado à lista." };
  });
}

export async function setShoppingDoneAction(input: { id: string; done: boolean }): Promise<ActionResult> {
  const p = z.object({ id: z.uuid(), done: z.boolean() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await setShoppingDone(db, p.data.id, p.data.done);
    return { ok: true };
  });
}

export async function clearBoughtAction(): Promise<ActionResult> {
  return runAction(async ({ db }) => {
    await clearBoughtShopping(db);
    return { ok: true, message: "Itens comprados removidos." };
  });
}

export async function addReminderAction(input: { title: string; remindOn: string; remindAt?: string | null }): Promise<ActionResult> {
  const p = z.object({ title: text(200), remindOn: date, remindAt: time }).safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  return runAction(async ({ db }) => {
    await addReminder(db, p.data);
    return { ok: true, message: "Lembrete criado." };
  });
}

export async function setReminderDoneAction(input: { id: string; done: boolean }): Promise<ActionResult> {
  const p = z.object({ id: z.uuid(), done: z.boolean() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await setReminderDone(db, p.data.id, p.data.done);
    return { ok: true };
  });
}

export async function deleteReminderAction(input: { id: string }): Promise<ActionResult> {
  const p = z.object({ id: z.uuid() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await deleteReminder(db, p.data.id);
    return { ok: true, message: "Lembrete excluído." };
  });
}

const areaInput = z.object({
  name: text(60),
  color: z.enum(AREA_COLORS),
  icon: optText(8),
});

export async function createAreaAction(input: { name: string; color: string; icon?: string | null }): Promise<ActionResult> {
  const p = areaInput.safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  return runAction(async ({ db }) => {
    await createArea(db, p.data);
    return { ok: true, message: "Área criada." };
  });
}

export async function updateAreaAction(input: {
  id: string;
  name: string;
  color: string;
  icon?: string | null;
  archived: boolean;
  hiddenInStats: boolean;
}): Promise<ActionResult> {
  const p = areaInput.extend({ id: z.uuid(), archived: z.boolean(), hiddenInStats: z.boolean() }).safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  return runAction(async ({ db }) => {
    await updateArea(db, p.data.id, p.data);
    return { ok: true, message: "Área salva." };
  });
}
