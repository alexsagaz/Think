"use server";

import { z } from "zod";
import { runAction } from "@/lib/actions/run";
import { taskInputSchema, type TaskInput } from "@/lib/db/schemas";
import { deleteTask, saveTask, setTaskStatus } from "@/lib/db/tasks";
import type { ActionResult } from "./action-types";

export async function saveTaskAction(input: TaskInput): Promise<ActionResult> {
  const parsed = taskInputSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
    return { ok: false, error: "Revise os campos destacados.", fieldErrors };
  }
  return runAction(async ({ db }) => {
    await saveTask(db, parsed.data);
    return { ok: true, message: parsed.data.id ? "Tarefa salva." : "Tarefa adicionada à fila." };
  });
}

const idSchema = z.object({ taskId: z.uuid() });

export async function setTaskStatusAction(input: { taskId: string; status: "concluida" | "cancelada" | "na_fila" }): Promise<ActionResult> {
  const parsed = idSchema.extend({ status: z.enum(["concluida", "cancelada", "na_fila"]) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await setTaskStatus(db, parsed.data.taskId, parsed.data.status);
    const msg = { concluida: "Tarefa concluída.", cancelada: "Tarefa cancelada.", na_fila: "Tarefa de volta à fila." };
    return { ok: true, message: msg[parsed.data.status] };
  });
}

export async function deleteTaskAction(input: { taskId: string }): Promise<ActionResult> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await deleteTask(db, parsed.data.taskId);
    return { ok: true, message: "Tarefa excluída." };
  });
}
