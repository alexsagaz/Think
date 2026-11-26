/** Captura e listas: caixa de entrada, ideias, compras, lembretes, projetos e áreas. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { AreaColor } from "@/lib/scheduler/types";
import { DbError, toDbError } from "./errors";
import { PROJECT_STATUSES, type ProjectStatus } from "./schemas";

function parse<T>(schema: z.ZodType<T>, rows: unknown, action: string): T[] {
  const r = z.array(schema).safeParse(rows ?? []);
  if (!r.success) throw new DbError(`${action}: resposta do banco em formato inesperado.`, r.error);
  return r.data;
}
const idOf = (data: unknown) => z.object({ id: z.uuid() }).parse(data).id;

// ---------- Caixa de entrada ----------

export interface InboxItem {
  id: string;
  text: string;
  createdAt: string;
}

export async function listInbox(db: SupabaseClient): Promise<InboxItem[]> {
  const { data, error } = await db.from("inbox_items").select("id, text, created_at").eq("status", "nova").order("created_at");
  if (error) throw toDbError("Carregar caixa de entrada", error);
  return parse(z.object({ id: z.uuid(), text: z.string(), created_at: z.string() }).transform((r) => ({ id: r.id, text: r.text, createdAt: r.created_at })), data, "Carregar caixa de entrada");
}

export async function countInbox(db: SupabaseClient): Promise<number> {
  const { count, error } = await db.from("inbox_items").select("id", { count: "exact", head: true }).eq("status", "nova");
  if (error) throw toDbError("Contar caixa de entrada", error);
  return count ?? 0;
}

export async function addInbox(db: SupabaseClient, text: string): Promise<string> {
  const { data, error } = await db.from("inbox_items").insert({ text }).select("id").single();
  if (error) throw toDbError("Guardar na caixa de entrada", error);
  return idOf(data);
}

export type TriageType = "tarefa" | "projeto" | "ideia" | "lembrete" | "compra" | "descartar";

export async function triage(db: SupabaseClient, itemId: string, type: TriageType, data: Record<string, unknown>): Promise<void> {
  const { error } = await db.rpc("triar_item", { p_item_id: itemId, p_type: type, p_data: data });
  if (error) throw toDbError("Triar", error);
}

// ---------- Ideias ----------

export interface Idea {
  id: string;
  title: string;
  notes: string | null;
  areaId: string | null;
  createdAt: string;
}

export async function listIdeas(db: SupabaseClient): Promise<Idea[]> {
  const { data, error } = await db.from("ideas").select("id, title, notes, area_id, created_at").eq("status", "aberta").order("created_at", { ascending: false });
  if (error) throw toDbError("Carregar ideias", error);
  return parse(
    z.object({ id: z.uuid(), title: z.string(), notes: z.string().nullable(), area_id: z.uuid().nullable(), created_at: z.string() }).transform((r) => ({
      id: r.id,
      title: r.title,
      notes: r.notes,
      areaId: r.area_id,
      createdAt: r.created_at,
    })),
    data,
    "Carregar ideias",
  );
}

export async function addIdea(db: SupabaseClient, p: { title: string; areaId: string | null; notes: string | null }): Promise<string> {
  const { data, error } = await db.from("ideas").insert({ title: p.title, area_id: p.areaId, notes: p.notes }).select("id").single();
  if (error) throw toDbError("Guardar ideia", error);
  return idOf(data);
}

export async function setIdeaStatus(db: SupabaseClient, id: string, status: "virou_tarefa" | "virou_projeto" | "arquivada"): Promise<void> {
  const { error } = await db.from("ideas").update({ status }).eq("id", id);
  if (error) throw toDbError("Atualizar ideia", error);
}

// ---------- Compras ----------

export interface ShoppingItem {
  id: string;
  title: string;
  done: boolean;
}

export async function listShopping(db: SupabaseClient): Promise<ShoppingItem[]> {
  const { data, error } = await db.from("shopping_items").select("id, title, done").order("done").order("created_at");
  if (error) throw toDbError("Carregar compras", error);
  return parse(z.object({ id: z.uuid(), title: z.string(), done: z.boolean() }), data, "Carregar compras");
}

export async function addShopping(db: SupabaseClient, title: string): Promise<void> {
  const { error } = await db.from("shopping_items").insert({ title });
  if (error) throw toDbError("Adicionar compra", error);
}

export async function setShoppingDone(db: SupabaseClient, id: string, done: boolean): Promise<void> {
  const { error } = await db.from("shopping_items").update({ done, done_at: done ? new Date().toISOString() : null }).eq("id", id);
  if (error) throw toDbError("Atualizar compra", error);
}

export async function clearBoughtShopping(db: SupabaseClient): Promise<void> {
  const { error } = await db.from("shopping_items").delete().eq("done", true);
  if (error) throw toDbError("Limpar compras", error);
}

// ---------- Lembretes ----------

export interface Reminder {
  id: string;
  title: string;
  remindOn: string;
  remindAt: string | null;
  done: boolean;
}

const reminderSchema = z
  .object({ id: z.uuid(), title: z.string(), remind_on: z.string(), remind_at: z.string().nullable(), done: z.boolean() })
  .transform((r) => ({ id: r.id, title: r.title, remindOn: r.remind_on, remindAt: r.remind_at ? r.remind_at.slice(0, 5) : null, done: r.done }));

export async function listReminders(db: SupabaseClient, opts: { from?: string; to?: string; onlyOpen?: boolean } = {}): Promise<Reminder[]> {
  let q = db.from("reminders").select("id, title, remind_on, remind_at, done").order("remind_on").order("remind_at", { nullsFirst: true });
  if (opts.from) q = q.gte("remind_on", opts.from);
  if (opts.to) q = q.lte("remind_on", opts.to);
  if (opts.onlyOpen) q = q.eq("done", false);
  const { data, error } = await q;
  if (error) throw toDbError("Carregar lembretes", error);
  return parse(reminderSchema, data, "Carregar lembretes");
}

export async function addReminder(db: SupabaseClient, p: { title: string; remindOn: string; remindAt: string | null }): Promise<void> {
  const { error } = await db.from("reminders").insert({ title: p.title, remind_on: p.remindOn, remind_at: p.remindAt });
  if (error) throw toDbError("Criar lembrete", error);
}

export async function setReminderDone(db: SupabaseClient, id: string, done: boolean): Promise<void> {
  const { error } = await db.from("reminders").update({ done }).eq("id", id);
  if (error) throw toDbError("Atualizar lembrete", error);
}

export async function deleteReminder(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.from("reminders").delete().eq("id", id);
  if (error) throw toDbError("Excluir lembrete", error);
}

// ---------- Projetos ----------

export async function createProject(db: SupabaseClient, p: { name: string; areaId: string | null; goal: string | null; steps: string[] }): Promise<string> {
  const { data, error } = await db.rpc("criar_projeto", { p_name: p.name, p_area_id: p.areaId, p_goal: p.goal, p_steps: p.steps });
  if (error) throw toDbError("Criar projeto", error);
  return z.uuid().parse(data);
}

export async function updateProject(
  db: SupabaseClient,
  id: string,
  p: { name: string; areaId: string | null; goal: string | null; notes: string | null; status: ProjectStatus },
): Promise<void> {
  if (!PROJECT_STATUSES.includes(p.status)) throw new DbError("Status inválido.");
  const { error } = await db
    .from("projects")
    .update({ name: p.name, area_id: p.areaId, goal: p.goal, notes: p.notes, status: p.status, archived: p.status === "concluido" })
    .eq("id", id);
  if (error) throw toDbError("Salvar projeto", error);
}

// ---------- Áreas ----------

export async function createArea(db: SupabaseClient, p: { name: string; color: AreaColor; icon: string | null }): Promise<void> {
  const { count } = await db.from("areas").select("id", { count: "exact", head: true });
  const { error } = await db.from("areas").insert({ name: p.name, color: p.color, icon: p.icon, position: (count ?? 0) + 1 });
  if (error) throw toDbError("Criar área", error);
}

export async function updateArea(
  db: SupabaseClient,
  id: string,
  p: { name: string; color: AreaColor; icon: string | null; archived: boolean; hiddenInStats: boolean },
): Promise<void> {
  const { error } = await db
    .from("areas")
    .update({ name: p.name, color: p.color, icon: p.icon, archived: p.archived, hidden_in_stats: p.hiddenInStats })
    .eq("id", id);
  if (error) throw toDbError("Salvar área", error);
}
