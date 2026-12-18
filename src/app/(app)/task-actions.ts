"use server";

import { z } from "zod";
import { runAction } from "@/lib/actions/run";
import { isoDate, taskDetailsSchema, taskInputSchema, type TaskDetailsInput, type TaskInput } from "@/lib/db/schemas";
import { addStep, clearReleased, deleteStep, deleteTask, saveTask, setFollowUp, setStepDone, setTaskProject, setTaskStatus } from "@/lib/db/tasks";
import { FOLLOW_UP_LABEL } from "@/lib/scheduler/follow-up";
import type { ActionResult } from "./action-types";

export async function saveTaskAction(input: TaskInput): Promise<ActionResult> {
  const parsed = taskInputSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    // Erros de "Mais detalhes" e das etapas usam o nome do campo de dentro (ex.: waitingFor).
    for (const i of parsed.error.issues) {
      const key = i.path[0] === "details" ? String(i.path[1] ?? "details") : i.path[0] === "steps" ? "steps" : String(i.path[0] ?? "form");
      fieldErrors[key] ??= i.message;
    }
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

export async function setTaskProjectAction(input: { taskId: string; projectId: string | null }): Promise<ActionResult> {
  const parsed = idSchema.extend({ projectId: z.uuid().nullable() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await setTaskProject(db, parsed.data.taskId, parsed.data.projectId);
    return { ok: true, message: parsed.data.projectId ? "Tarefa movida para o projeto." : "Tarefa tirada do projeto." };
  });
}

// ---------- Situação e etapas (decisão 83) ----------

/** Troca só a situação, com os dados que ela pede. */
export async function setFollowUpAction(input: { taskId: string } & TaskDetailsInput): Promise<ActionResult> {
  const { taskId, ...rest } = input;
  if (!z.uuid().safeParse(taskId).success) return { ok: false, error: "Pedido inválido." };
  const parsed = taskDetailsSchema.safeParse(rest);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revise a situação." };
  return runAction(async ({ db }) => {
    await setFollowUp(db, taskId, parsed.data);
    return { ok: true, message: `Situação: ${FOLLOW_UP_LABEL[parsed.data.followUpStatus].toLowerCase()}.` };
  });
}

/** Ações rápidas da cobrança no Hoje: "Recebi" (volta a em andamento) ou cobrar de novo noutra data. */
export async function followUpQuickAction(input: { taskId: string; action: "recebi" } | { taskId: string; action: "adiar"; followUpOn: string }): Promise<ActionResult> {
  const parsed = z
    .discriminatedUnion("action", [
      z.object({ taskId: z.uuid(), action: z.literal("recebi") }),
      z.object({ taskId: z.uuid(), action: z.literal("adiar"), followUpOn: isoDate }),
    ])
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  const d = parsed.data;
  return runAction(async ({ db }) => {
    if (d.action === "recebi") {
      await setFollowUp(db, d.taskId, { followUpStatus: "em_andamento" });
      return { ok: true, message: "Situação: em andamento." };
    }
    await setFollowUp(db, d.taskId, { followUpStatus: "aguardando", followUpOn: d.followUpOn });
    return { ok: true, message: "Cobrança remarcada." };
  });
}

export type StepToggleResult = { ok: true; message?: string; taskId: string; allDone: boolean; label: string } | { ok: false; error: string };

/** Marca uma etapa sem abrir a tarefa. `allDone` deixa a tela sugerir concluir (nunca conclui sozinha). */
export async function toggleStepAction(input: { stepId: string; done: boolean }): Promise<StepToggleResult> {
  const parsed = z.object({ stepId: z.uuid(), done: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    const p = await setStepDone(db, parsed.data.stepId, parsed.data.done);
    return { ok: true as const, taskId: p.taskId, allDone: p.total > 0 && p.done === p.total, label: `${p.done}/${p.total} etapas` };
  }, "etapa");
}

export async function addStepAction(input: { taskId: string; title: string }): Promise<ActionResult> {
  const parsed = idSchema.extend({ title: z.string().trim().min(1, "Etapa sem título.").max(200) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Pedido inválido." };
  return runAction(async ({ db }) => {
    await addStep(db, parsed.data.taskId, parsed.data.title);
    return { ok: true };
  });
}

export async function deleteStepAction(input: { stepId: string }): Promise<ActionResult> {
  const parsed = z.object({ stepId: z.uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await deleteStep(db, parsed.data.stepId);
    return { ok: true };
  });
}


/** Abriu a tarefa (editar ou Foco): some o aviso "Liberada". Sem refresh; a tela some com o selo sozinha. */
export async function clearReleasedAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return runAction(
    async ({ db }) => {
      await clearReleased(db, parsed.data.id);
      return { ok: true };
    },
    "tarefa_liberada_vista",
    { refresh: false },
  );
}
