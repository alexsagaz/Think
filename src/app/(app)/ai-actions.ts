"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { runAction, runQuery } from "@/lib/actions/run";
import { CAPTURE_KINDS, MAX_CAPTURE_ITEMS, organizeCapture, type CaptureItem } from "@/lib/ai/capture";
import type { AiContext } from "@/lib/ai/context";
import { requireAi } from "@/lib/ai/gemini";
import { AiError } from "@/lib/ai/provider";
import { suggestTaskFields, type TaskSuggestion } from "@/lib/ai/task-fill";
import { addReminder, addShopping } from "@/lib/db/capture";
import { addAppointment, planTask } from "@/lib/db/flex";
import { createNote } from "@/lib/db/notes";
import { loadAreas } from "@/lib/db/routine";
import { taskInputSchema } from "@/lib/db/schemas";
import { listProjects, saveTask } from "@/lib/db/tasks";
import { WEEKDAY_LONG } from "@/lib/labels";
import { isoWeekday, isValidHHMM, isValidIsoDate, parseHHMM } from "@/lib/scheduler/time";
import type { ActionResult } from "./action-types";

/** Contexto mínimo (decisão 82): nomes de áreas e projetos ativos e a data. Nada de humor, notas ou diário. */
async function aiContext(db: SupabaseClient, today: string): Promise<AiContext> {
  const [areas, projects] = await Promise.all([loadAreas(db), listProjects(db)]);
  const active = areas.filter((a) => !a.archived);
  const nameOf = new Map(areas.map((a) => [a.id, a.name]));
  return {
    today,
    weekday: WEEKDAY_LONG[isoWeekday(today)],
    areas: active.map((a) => ({ id: a.id, name: a.name, parentName: a.parentId ? (nameOf.get(a.parentId) ?? null) : null })),
    projects: projects.filter((p) => p.status === "ativo" && !p.archived).map((p) => ({ id: p.id, name: p.name, areaName: p.areaId ? (nameOf.get(p.areaId) ?? null) : null })),
  };
}

type AiResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Erro da IA vira mensagem pronta; o resto segue o tratamento padrão. */
async function withAi<T>(fn: (db: SupabaseClient, today: string) => Promise<T>): Promise<AiResult<T>> {
  let aiError: string | null = null;
  const r = await runQuery(async ({ db, today }) => {
    try {
      return await fn(db, today);
    } catch (e) {
      if (e instanceof AiError) {
        console.error("IA", e.kind, e.cause);
        aiError = e.message;
        return null;
      }
      throw e;
    }
  });
  if (aiError) return { ok: false, error: aiError };
  if (!r.ok) return r;
  return { ok: true, data: r.data as T };
}

/** Completar com IA: só devolve a sugestão; o formulário aplica e a usuária salva. */
export async function suggestTaskAction(input: { title: string; notes?: string }): Promise<AiResult<TaskSuggestion>> {
  const p = z.object({ title: z.string().trim().min(1, "Escreva a tarefa primeiro.").max(200), notes: z.string().max(4000).optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Pedido inválido." };
  return withAi(async (db, today) => suggestTaskFields(requireAi(), await aiContext(db, today), { title: p.data.title, notes: p.data.notes ?? "" }));
}

/** Organizar com IA: separa o texto em itens e perguntas. Nada é salvo aqui. */
export async function organizeCaptureAction(input: { text: string }): Promise<AiResult<CaptureItem[]>> {
  const p = z.object({ text: z.string().trim().min(3, "Escreva ou dite algo primeiro.").max(4000, "Texto longo demais (até 4000 caracteres).") }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Pedido inválido." };
  return withAi(async (db, today) => organizeCapture(requireAi(), await aiContext(db, today), p.data.text));
}

// ---------- Salvar o que a usuária revisou ----------

const optDate = z.string().refine(isValidIsoDate, "Data inválida.").nullable();
const optTime = z.string().refine(isValidHHMM, "Horário inválido.").nullable();

const savedItem = z
  .object({
    kind: z.enum(CAPTURE_KINDS),
    title: z.string().trim().min(1, "Um item ficou sem título.").max(200),
    date: optDate,
    start: optTime,
    end: optTime,
    estimatedMin: z.number().int().min(5).max(1440).nullable(),
    areaId: z.uuid().nullable(),
    projectId: z.uuid().nullable(),
    notes: z.string().trim().max(4000).nullable(),
  })
  .superRefine((v, c) => {
    if ((v.kind === "compromisso" || v.kind === "lembrete") && !v.date) c.addIssue({ code: "custom", message: `“${v.title}” precisa de um dia.` });
    if (v.kind === "compromisso" && !v.start) c.addIssue({ code: "custom", message: `“${v.title}” precisa de um horário.` });
    if (v.kind === "compromisso" && v.start && v.end && parseHHMM(v.end) <= parseHHMM(v.start)) c.addIssue({ code: "custom", message: `“${v.title}”: o fim precisa ser depois do início.` });
  });

export type SavedCaptureItem = z.input<typeof savedItem>;

export async function saveCapturedAction(input: { items: SavedCaptureItem[] }): Promise<ActionResult> {
  const p = z.object({ items: z.array(savedItem).min(1, "Marque pelo menos um item.").max(MAX_CAPTURE_ITEMS) }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Pedido inválido." };
  return runAction(async ({ db, timezone }) => {
    let saved = 0;
    for (const it of p.data.items) {
      switch (it.kind) {
        case "tarefa": {
          const id = await saveTask(db, taskInputSchema.parse({ title: it.title, notes: it.notes, areaId: it.areaId, projectId: it.projectId, estimatedMin: it.estimatedMin }));
          if (it.date) await planTask(db, id, it.date, null);
          break;
        }
        case "compromisso": {
          const start = parseHHMM(it.start!);
          const end = it.end ? parseHHMM(it.end) : Math.min(start + 60, 1439);
          await addAppointment(db, { title: it.title, date: it.date!, start, end, notes: it.notes, timezone });
          break;
        }
        case "lembrete":
          await addReminder(db, { title: it.title, remindOn: it.date!, remindAt: it.start });
          break;
        case "compra":
          await addShopping(db, it.title);
          break;
        case "nota":
          await createNote(db, { title: it.title, body: it.notes ?? "", kind: "nota", url: null, areaId: it.areaId });
          break;
      }
      saved += 1;
    }
    return { ok: true, message: saved === 1 ? "1 item salvo." : `${saved} itens salvos.` };
  }, "captura-ia");
}
