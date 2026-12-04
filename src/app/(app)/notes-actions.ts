"use server";

import { z } from "zod";
import { runAction } from "@/lib/actions/run";
import {
  addLink,
  createNote,
  deleteNote,
  getNote,
  LINK_TYPES,
  NOTE_KINDS,
  projectFromNote,
  removeLink,
  setNoteFlags,
  taskFromNote,
  updateNote,
} from "@/lib/db/notes";
import type { ActionResult } from "./action-types";

const url = z
  .string()
  .trim()
  .max(2000)
  .nullable()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^https?:\/\/\S+$/i.test(v), "Endereço precisa começar com http:// ou https://.");

const noteInput = z.object({
  title: z.string().trim().min(1, "Dê um título.").max(200, "Título com até 200 caracteres."),
  body: z.string().max(100000, "Texto grande demais (até 100 mil caracteres)."),
  kind: z.enum(NOTE_KINDS),
  url,
  areaId: z.uuid().nullable(),
});
const ref = z.object({ type: z.enum(LINK_TYPES), id: z.uuid() });

function first(e: z.ZodError) {
  return e.issues[0]?.message ?? "Dados inválidos.";
}

export type CreateResult = { ok: true; id: string; message?: string } | { ok: false; error: string };

export async function createNoteAction(input: z.input<typeof noteInput> & { linkTo?: { type: string; id: string } | null }): Promise<CreateResult> {
  const p = noteInput.extend({ linkTo: ref.nullable().optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  const { linkTo, ...note } = p.data;
  return runAction(
    async ({ db }) => {
      const id = await createNote(db, note);
      if (linkTo) await addLink(db, { type: "nota", id }, linkTo);
      return { ok: true as const, id, message: note.kind === "ideia" ? "Ideia guardada." : "Nota guardada." };
    },
    "nota:criar",
  );
}

/** Salvamento automático do editor: não redesenha a tela (só confirma). */
export async function saveNoteAction(input: z.input<typeof noteInput> & { id: string }): Promise<ActionResult> {
  const p = noteInput.extend({ id: z.uuid() }).safeParse(input);
  if (!p.success) return { ok: false, error: first(p.error) };
  const { id, ...note } = p.data;
  return runAction(
    async ({ db }) => {
      await updateNote(db, id, note);
      return { ok: true };
    },
    "nota:salvar",
    { refresh: false },
  );
}

export async function setNoteFlagsAction(input: { id: string; archived?: boolean; pinned?: boolean }): Promise<ActionResult> {
  const p = z.object({ id: z.uuid(), archived: z.boolean().optional(), pinned: z.boolean().optional() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido inválido." };
  const { id, ...flags } = p.data;
  return runAction(async ({ db }) => {
    await setNoteFlags(db, id, flags);
    const message = flags.archived === true ? "Nota arquivada." : flags.archived === false ? "Nota de volta às ativas." : flags.pinned ? "Fixada no topo." : "Desafixada.";
    return { ok: true, message };
  }, "nota:marcar");
}

export async function deleteNoteAction(input: { id: string }): Promise<ActionResult> {
  const p = z.object({ id: z.uuid() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await deleteNote(db, p.data.id);
    return { ok: true, message: "Nota excluída." };
  }, "nota:excluir", { refresh: false }); // a tela da nota sai em seguida
}

export async function addLinkAction(input: { a: { type: string; id: string }; b: { type: string; id: string } }): Promise<ActionResult> {
  const p = z.object({ a: ref, b: ref }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await addLink(db, p.data.a, p.data.b);
    return { ok: true, message: "Ligado." };
  }, "ligacao:criar");
}

export async function removeLinkAction(input: { linkId: string }): Promise<ActionResult> {
  const p = z.object({ linkId: z.uuid() }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    await removeLink(db, p.data.linkId);
    return { ok: true, message: "Ligação desfeita." };
  }, "ligacao:remover");
}

/** "Virar tarefa" ou "virar projeto": cria o registro e deixa ligado à nota, que continua guardada. */
export async function convertNoteAction(input: { id: string; to: "tarefa" | "projeto" }): Promise<CreateResult> {
  const p = z.object({ id: z.uuid(), to: z.enum(["tarefa", "projeto"]) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Pedido inválido." };
  return runAction(async ({ db }) => {
    const note = await getNote(db, p.data.id);
    if (!note) return { ok: false as const, error: "Nota não encontrada." };
    if (p.data.to === "tarefa") {
      const id = await taskFromNote(db, note);
      return { ok: true as const, id, message: "Virou tarefa (está na fila) e ficou ligada à nota." };
    }
    const id = await projectFromNote(db, note);
    return { ok: true as const, id, message: "Virou projeto e ficou ligado à nota." };
  }, "nota:converter");
}
