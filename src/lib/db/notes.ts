/** Notas (Markdown) e ligações genéricas entre nota, tarefa e projeto (decisão 75). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DbError, toDbError } from "./errors";

export const NOTE_KINDS = ["nota", "ideia", "link", "pensamento"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export const NOTE_KIND_LABEL: Record<NoteKind, string> = { nota: "Nota", ideia: "Ideia", link: "Link", pensamento: "Pensamento" };

export const LINK_TYPES = ["nota", "tarefa", "projeto"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export interface NoteSummary {
  id: string;
  title: string;
  kind: NoteKind;
  url: string | null;
  areaId: string | null;
  archived: boolean;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  /** Começo do texto, sem marcação, para cartões e busca. */
  excerpt: string;
}

export interface Note extends NoteSummary {
  body: string;
}

const COLUMNS = "id, title, body, kind, url, area_id, status, pinned, created_at, updated_at";

/** Tira a marcação mais comum do Markdown para mostrar um trecho limpo. */
export function plainExcerpt(body: string, max = 220): string {
  const text = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/\[[ xX]\]\s*/g, "")
    .replace(/[*_`~|]/g, " ")
    .replace(/:?-{3,}:?/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

const noteRow = z
  .object({
    id: z.uuid(),
    title: z.string(),
    body: z.string(),
    kind: z.enum(NOTE_KINDS),
    url: z.string().nullable(),
    area_id: z.uuid().nullable(),
    status: z.enum(["ativa", "arquivada"]),
    pinned: z.boolean(),
    created_at: z.string(),
    updated_at: z.string(),
  })
  .transform(
    (r): Note => ({
      id: r.id,
      title: r.title,
      body: r.body,
      kind: r.kind,
      url: r.url,
      areaId: r.area_id,
      archived: r.status === "arquivada",
      pinned: r.pinned,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      excerpt: plainExcerpt(r.body),
    }),
  );

function parseRows(rows: unknown, action: string): Note[] {
  const r = z.array(noteRow).safeParse(rows ?? []);
  if (!r.success) throw new DbError(`${action}: resposta do banco em formato inesperado.`, r.error);
  return r.data;
}

const idOf = (data: unknown) => z.object({ id: z.uuid() }).parse(data).id;

/** Todas as notas (ativas e arquivadas), fixadas e recentes primeiro. O corpo não vai para a lista. */
export async function listNotes(db: SupabaseClient, limit = 1000): Promise<NoteSummary[]> {
  const { data, error } = await db.from("notes").select(COLUMNS).order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(limit);
  if (error) throw toDbError("Carregar notas", error);
  return parseRows(data, "Carregar notas").map(({ body: _body, ...rest }) => rest);
}

/** Últimas notas criadas (capturas recentes da Visão geral). */
export async function listRecentNotes(db: SupabaseClient, limit = 3): Promise<NoteSummary[]> {
  const { data, error } = await db.from("notes").select(COLUMNS).eq("status", "ativa").order("created_at", { ascending: false }).limit(limit);
  if (error) throw toDbError("Carregar notas recentes", error);
  return parseRows(data, "Carregar notas recentes").map(({ body: _body, ...rest }) => rest);
}

export async function getNote(db: SupabaseClient, id: string): Promise<Note | null> {
  const { data, error } = await db.from("notes").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw toDbError("Carregar nota", error);
  return data ? (parseRows([data], "Carregar nota")[0] ?? null) : null;
}

export interface NoteInput {
  title: string;
  body: string;
  kind: NoteKind;
  url: string | null;
  areaId: string | null;
}

export async function createNote(db: SupabaseClient, n: NoteInput): Promise<string> {
  const { data, error } = await db
    .from("notes")
    .insert({ title: n.title, body: n.body, kind: n.kind, url: n.kind === "link" ? n.url : null, area_id: n.areaId })
    .select("id")
    .single();
  if (error) throw toDbError("Guardar nota", error);
  return idOf(data);
}

export async function updateNote(db: SupabaseClient, id: string, n: NoteInput): Promise<void> {
  const { error } = await db
    .from("notes")
    .update({ title: n.title, body: n.body, kind: n.kind, url: n.kind === "link" ? n.url : null, area_id: n.areaId })
    .eq("id", id);
  if (error) throw toDbError("Salvar nota", error);
}

export async function setNoteFlags(db: SupabaseClient, id: string, flags: { archived?: boolean; pinned?: boolean }): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (flags.archived !== undefined) patch.status = flags.archived ? "arquivada" : "ativa";
  if (flags.pinned !== undefined) patch.pinned = flags.pinned;
  const { error } = await db.from("notes").update(patch).eq("id", id);
  if (error) throw toDbError("Atualizar nota", error);
}

export async function deleteNote(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.from("notes").delete().eq("id", id);
  if (error) throw toDbError("Excluir nota", error);
}

// ---------- Ligações ----------

export interface Ref {
  type: LinkType;
  id: string;
}

/** Ligação vista a partir de um registro: o outro lado. */
export interface LinkedRef extends Ref {
  linkId: string;
}

/**
 * O par é gravado sempre na mesma ordem, então a ligação vale nos dois sentidos
 * e a restrição única impede a duplicata invertida.
 */
export function orderPair(a: Ref, b: Ref): [Ref, Ref] {
  return `${a.type}:${a.id}` <= `${b.type}:${b.id}` ? [a, b] : [b, a];
}

const linkRow = z.object({ id: z.uuid(), from_type: z.enum(LINK_TYPES), from_id: z.uuid(), to_type: z.enum(LINK_TYPES), to_id: z.uuid() });

export async function listLinks(db: SupabaseClient, of: Ref): Promise<LinkedRef[]> {
  const { data, error } = await db
    .from("links")
    .select("id, from_type, from_id, to_type, to_id")
    .or(`and(from_type.eq.${of.type},from_id.eq.${of.id}),and(to_type.eq.${of.type},to_id.eq.${of.id})`)
    .order("created_at");
  if (error) throw toDbError("Carregar ligações", error);
  const rows = z.array(linkRow).safeParse(data ?? []);
  if (!rows.success) throw new DbError("Carregar ligações: resposta do banco em formato inesperado.", rows.error);
  return rows.data.map((r) =>
    r.from_type === of.type && r.from_id === of.id ? { linkId: r.id, type: r.to_type, id: r.to_id } : { linkId: r.id, type: r.from_type, id: r.from_id },
  );
}

export async function addLink(db: SupabaseClient, a: Ref, b: Ref): Promise<void> {
  if (a.type === b.type && a.id === b.id) throw new DbError("Um registro não se liga a ele mesmo.");
  const [from, to] = orderPair(a, b);
  const { error } = await db
    .from("links")
    .upsert({ from_type: from.type, from_id: from.id, to_type: to.type, to_id: to.id }, { onConflict: "user_id,from_type,from_id,to_type,to_id", ignoreDuplicates: true });
  if (error) throw toDbError("Ligar registros", error);
}

export async function removeLink(db: SupabaseClient, linkId: string): Promise<void> {
  const { error } = await db.from("links").delete().eq("id", linkId);
  if (error) throw toDbError("Desfazer ligação", error);
}

/** Cria uma tarefa (na fila) a partir da nota e já deixa as duas ligadas. */
export async function taskFromNote(db: SupabaseClient, note: { id: string; title: string; areaId: string | null }): Promise<string> {
  const { data, error } = await db.from("tasks").insert({ title: note.title.slice(0, 200), area_id: note.areaId }).select("id").single();
  if (error) throw toDbError("Criar tarefa", error);
  const taskId = idOf(data);
  await addLink(db, { type: "nota", id: note.id }, { type: "tarefa", id: taskId });
  return taskId;
}

/** Cria um projeto a partir da nota (usa a mesma função do banco da captura) e liga os dois. */
export async function projectFromNote(db: SupabaseClient, note: { id: string; title: string; areaId: string | null }): Promise<string> {
  const { data, error } = await db.rpc("criar_projeto", { p_name: note.title.slice(0, 80), p_area_id: note.areaId, p_goal: null, p_steps: [] });
  if (error) throw toDbError("Criar projeto", error);
  const projectId = z.uuid().parse(data);
  await addLink(db, { type: "nota", id: note.id }, { type: "projeto", id: projectId });
  return projectId;
}
