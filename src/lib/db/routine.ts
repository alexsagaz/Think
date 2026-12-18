/**
 * Acesso a dados da rotina (perfis, blocos, recorrências e preferências).
 * Todas as respostas são validadas com zod; o RLS garante o isolamento por usuária.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Area, RecurringActivity, Routine, UserPreferences, Weekday } from "@/lib/scheduler/types";
import { toSeedPayload } from "@/lib/seed/rotina-base";
import { DbError, toDbError } from "./errors";
import {
  areaRowSchema,
  blockRowSchema,
  preferencesRowSchema,
  profileRowSchema,
  recurringRowSchema,
  type ValidBlockInput,
} from "./schemas";

const BLOCK_COLUMNS =
  "id, profile_id, title, weekdays, start_time, end_time, kind, theme, energy_level, accepts_tasks, active, notes, is_habit, area_id";

function parseRows<T>(schema: z.ZodType<T>, rows: unknown, action: string): T[] {
  const parsed = z.array(schema).safeParse(rows ?? []);
  if (!parsed.success) throw new DbError(`${action}: resposta do banco em formato inesperado.`, parsed.error);
  return parsed.data;
}

/**
 * Rotina completa (perfis, blocos e áreas). Se ainda não houver nenhum perfil,
 * grava a rotina-base e carrega de novo: a garantia que antes rodava em toda
 * requisição só custa uma ida extra ao banco no primeiro acesso (decisão 53).
 */
export async function loadRoutine(db: SupabaseClient): Promise<Routine> {
  const routine = await fetchRoutine(db);
  if (routine.profiles.length > 0) return routine;
  await ensureRotinaBase(db);
  return fetchRoutine(db);
}

async function fetchRoutine(db: SupabaseClient): Promise<Routine> {
  const [profiles, blocks, areas] = await Promise.all([
    db.from("routine_profiles").select("id, key, name, weekdays").order("created_at"),
    db.from("routine_blocks").select(BLOCK_COLUMNS).order("start_time"),
    loadAreas(db),
  ]);
  if (profiles.error) throw toDbError("Carregar perfis", profiles.error);
  if (blocks.error) throw toDbError("Carregar blocos", blocks.error);
  return {
    profiles: parseRows(profileRowSchema, profiles.data, "Carregar perfis"),
    blocks: parseRows(blockRowSchema, blocks.data, "Carregar blocos"),
    areas,
  };
}

export async function loadAreas(db: SupabaseClient): Promise<Area[]> {
  const { data, error } = await db
    .from("areas")
    .select("id, name, color, icon, position, archived, hidden_in_stats, legacy_theme, parent_id")
    .order("position")
    .order("name");
  if (error) throw toDbError("Carregar áreas", error);
  return parseRows(areaRowSchema, data, "Carregar áreas");
}

/** Área "Casa" (veio do tema casa) ou, na falta, a que se chama Casa. */
export function casaAreaId(areas: readonly Area[]): string | null {
  return (areas.find((a) => a.legacyTheme === "casa") ?? areas.find((a) => a.name.toLowerCase() === "casa"))?.id ?? null;
}

export async function loadRecurring(db: SupabaseClient): Promise<RecurringActivity[]> {
  const { data, error } = await db
    .from("recurring_activities")
    .select(
      "id, title, theme, kind, weekdays, times_per_week, target_interval_days, duration_min, energy_level, notes, active, area_id, preferred_time",
    )
    .order("created_at");
  if (error) throw toDbError("Carregar recorrências", error);
  return parseRows(recurringRowSchema, data, "Carregar recorrências");
}

export async function loadPreferences(db: SupabaseClient): Promise<UserPreferences | null> {
  const { data, error } = await db
    .from("user_preferences")
    .select("timezone, energy_curve, study_focus_min, study_break_min, default_min_session_min")
    .maybeSingle();
  if (error) throw toDbError("Carregar preferências", error);
  if (!data) return null;
  const parsed = preferencesRowSchema.safeParse(data);
  if (!parsed.success) throw new DbError("Carregar preferências: formato inesperado.", parsed.error);
  return parsed.data;
}

/** Grava a rotina-base se a usuária ainda não tiver nenhuma. Retorna `true` se gravou. */
export async function ensureRotinaBase(db: SupabaseClient): Promise<boolean> {
  const existing = await db.from("routine_profiles").select("id", { count: "exact", head: true });
  if (existing.error) throw toDbError("Verificar rotina", existing.error);
  if ((existing.count ?? 0) > 0) return false;
  const { data, error } = await db.rpc("aplicar_rotina_base", { payload: toSeedPayload() });
  if (error) throw toDbError("Criar rotina-base", error);
  return data === true;
}

function blockToRow(input: ValidBlockInput) {
  return {
    profile_id: input.profileId,
    title: input.title,
    weekdays: input.weekdays,
    start_time: input.start,
    end_time: input.end,
    kind: input.kind,
    area_id: input.areaId,
    energy_level: input.energyLevel,
    accepts_tasks: input.acceptsTasks,
    active: input.active,
    notes: input.notes,
    is_habit: input.isHabit,
  };
}

export async function insertBlock(db: SupabaseClient, input: ValidBlockInput): Promise<string> {
  const { data, error } = await db.from("routine_blocks").insert(blockToRow(input)).select("id").single();
  if (error) throw toDbError("Criar bloco", error);
  return z.object({ id: z.uuid() }).parse(data).id;
}

export async function updateBlock(db: SupabaseClient, id: string, input: ValidBlockInput): Promise<void> {
  const { data, error } = await db.from("routine_blocks").update(blockToRow(input)).eq("id", id).select("id");
  if (error) throw toDbError("Salvar bloco", error);
  if (!data || data.length === 0) throw new DbError("Salvar bloco: bloco não encontrado.");
}

export async function updateBlockTime(db: SupabaseClient, id: string, start: string, end: string): Promise<void> {
  const { data, error } = await db
    .from("routine_blocks")
    .update({ start_time: start, end_time: end })
    .eq("id", id)
    .select("id");
  if (error) throw toDbError("Mover bloco", error);
  if (!data || data.length === 0) throw new DbError("Mover bloco: bloco não encontrado.");
}

export async function setBlockActive(db: SupabaseClient, id: string, active: boolean): Promise<void> {
  const { data, error } = await db.from("routine_blocks").update({ active }).eq("id", id).select("id");
  if (error) throw toDbError("Atualizar bloco", error);
  if (!data || data.length === 0) throw new DbError("Atualizar bloco: bloco não encontrado.");
}

export async function deleteBlock(db: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await db.from("routine_blocks").delete().eq("id", id).select("id");
  if (error) throw toDbError("Excluir bloco", error);
  if (!data || data.length === 0) throw new DbError("Excluir bloco: bloco não encontrado.");
}

/** Separa um dia de um bloco compartilhado (cópia só para aquele dia, com o novo horário). */
export async function splitBlock(
  db: SupabaseClient,
  params: { blockId: string; weekday: Weekday; start: string; end: string },
): Promise<string> {
  const { data, error } = await db.rpc("dividir_bloco", {
    p_block_id: params.blockId,
    p_weekday: params.weekday,
    p_start: params.start,
    p_end: params.end,
  });
  if (error) throw toDbError("Mover bloco", error);
  return z.uuid().parse(data);
}

/** Atribui um dia da semana a um perfil (removendo-o dos demais) numa transação. */
export async function assignWeekday(db: SupabaseClient, weekday: Weekday, profileId: string): Promise<void> {
  const { error } = await db.rpc("atribuir_dia_perfil", { p_weekday: weekday, p_profile_id: profileId });
  if (error) throw toDbError("Atribuir dia", error);
}
