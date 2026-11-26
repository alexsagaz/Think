"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { DbError } from "@/lib/db/errors";
import {
  assignWeekday,
  deleteBlock,
  insertBlock,
  loadRoutine,
  setBlockActive,
  splitBlock,
  updateBlock,
  updateBlockTime,
} from "@/lib/db/routine";
import {
  assignWeekdayInputSchema,
  blockIdSchema,
  blockInputSchema,
  moveBlockInputSchema,
  toggleActiveInputSchema,
  type BlockInput,
  type MoveBlockInput,
} from "@/lib/db/schemas";
import { conflictsForBlockChange, effectiveWeekdays, type RoutineConflict } from "@/lib/scheduler/routine";
import { formatHHMM, parseHHMM } from "@/lib/scheduler/time";
import type { Routine, RoutineBlock, Weekday } from "@/lib/scheduler/types";
import { SupabaseConfigError } from "@/lib/supabase/env";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import type { ActionResult, ConflictView } from "./action-types";

async function run(fn: (db: SupabaseClient) => Promise<ActionResult>): Promise<ActionResult> {
  try {
    const db = await createClient();
    const user = await getCurrentUser(db);
    if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };
    const result = await fn(db);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    if (error instanceof DbError || error instanceof SupabaseConfigError) {
      console.error(error.name, error.message, error instanceof DbError ? error.cause : "");
      return { ok: false, error: error.message };
    }
    console.error(error);
    return { ok: false, error: "Erro inesperado. Tente novamente." };
  }
}

function toConflictViews(conflicts: RoutineConflict[], routine: Routine): ConflictView[] {
  return conflicts.map((c) => {
    const other = routine.blocks.find((b) => b.id === c.otherBlockId);
    return {
      weekday: c.weekday,
      otherTitle: other?.title ?? "Outro bloco",
      otherRange: other ? `${formatHHMM(other.start)}–${formatHHMM(other.end)}` : "",
      overlap: `${formatHHMM(c.start)}–${formatHHMM(c.end)}`,
    };
  });
}

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

const NEW_BLOCK_ID = "__novo__";

/** Cria ou edita um bloco do modelo semanal. Com sobreposição, exige `force`. */
export async function saveBlockAction(input: BlockInput, force = false): Promise<ActionResult> {
  const parsed = blockInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Revise os campos destacados.", fieldErrors: fieldErrors(parsed.error.issues) };
  }
  const value = parsed.data;

  return run(async (db) => {
    const routine = await loadRoutine(db);
    if (!routine.profiles.some((p) => p.id === value.profileId)) return { ok: false, error: "Perfil não encontrado." };
    if (value.id && !routine.blocks.some((b) => b.id === value.id)) return { ok: false, error: "Bloco não encontrado." };

    const candidate: RoutineBlock = {
      id: value.id ?? NEW_BLOCK_ID,
      profileId: value.profileId,
      title: value.title,
      weekdays: value.weekdays,
      start: parseHHMM(value.start),
      end: parseHHMM(value.end),
      kind: value.kind,
      theme: null,
      areaId: value.areaId,
      energyLevel: value.energyLevel,
      acceptsTasks: value.acceptsTasks,
      active: value.active,
      notes: value.notes,
      isHabit: value.isHabit,
    };
    const conflicts = conflictsForBlockChange(routine, candidate);
    if (conflicts.length > 0 && !force) return { ok: false, conflicts: toConflictViews(conflicts, routine) };

    if (value.id) await updateBlock(db, value.id, value);
    else await insertBlock(db, value);
    return { ok: true, message: value.id ? "Bloco salvo." : "Bloco criado." };
  });
}

/** Move um bloco (arrastar e soltar): em todos os dias do perfil ou só naquele dia da semana. */
export async function moveBlockAction(input: MoveBlockInput, force = false): Promise<ActionResult> {
  const parsed = moveBlockInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Movimento inválido." };
  const { blockId, weekday, start, end, scope } = parsed.data;

  return run(async (db) => {
    const routine = await loadRoutine(db);
    const block = routine.blocks.find((b) => b.id === blockId);
    const profile = block && routine.profiles.find((p) => p.id === block.profileId);
    if (!block || !profile) return { ok: false, error: "Bloco não encontrado." };

    const days = effectiveWeekdays(block, profile);
    if (!days.includes(weekday)) return { ok: false, error: "Este bloco não vale para o dia escolhido." };

    const startMin = parseHHMM(start);
    const endMin = parseHHMM(end);
    const splitting = scope === "dia" && days.length > 1;

    // Rotina como ficaria: ao separar um dia, o original deixa de valer naquele dia.
    const remaining: Weekday[] = days.filter((d) => d !== weekday);
    const routineForCheck: Routine = splitting
      ? {
          profiles: routine.profiles,
          blocks: routine.blocks.map((b) => (b.id === block.id ? { ...b, weekdays: remaining } : b)),
        }
      : routine;
    const candidate: RoutineBlock = splitting
      ? { ...block, id: NEW_BLOCK_ID, weekdays: [weekday], start: startMin, end: endMin }
      : { ...block, start: startMin, end: endMin };

    const conflicts = conflictsForBlockChange(routineForCheck, candidate);
    if (conflicts.length > 0 && !force) return { ok: false, conflicts: toConflictViews(conflicts, routine) };

    if (scope === "dia") await splitBlock(db, { blockId, weekday, start, end });
    else await updateBlockTime(db, blockId, start, end);
    return { ok: true, message: `“${block.title}” agora vai de ${start} a ${end}.` };
  });
}

/** Ativa ou desativa um bloco. Ativar com sobreposição exige `force`. */
export async function toggleBlockActiveAction(
  input: { blockId: string; active: boolean },
  force = false,
): Promise<ActionResult> {
  const parsed = toggleActiveInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  const { blockId, active } = parsed.data;

  return run(async (db) => {
    const routine = await loadRoutine(db);
    const block = routine.blocks.find((b) => b.id === blockId);
    if (!block) return { ok: false, error: "Bloco não encontrado." };
    if (active) {
      const conflicts = conflictsForBlockChange(routine, { ...block, active: true });
      if (conflicts.length > 0 && !force) return { ok: false, conflicts: toConflictViews(conflicts, routine) };
    }
    await setBlockActive(db, blockId, active);
    return { ok: true, message: active ? "Bloco ativado." : "Bloco desativado." };
  });
}

export async function deleteBlockAction(input: { blockId: string }): Promise<ActionResult> {
  const parsed = blockIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return run(async (db) => {
    await deleteBlock(db, parsed.data.blockId);
    return { ok: true, message: "Bloco excluído." };
  });
}

export async function assignWeekdayAction(input: { weekday: number; profileId: string }): Promise<ActionResult> {
  const parsed = assignWeekdayInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pedido inválido." };
  return run(async (db) => {
    await assignWeekday(db, parsed.data.weekday, parsed.data.profileId);
    return { ok: true, message: "Dia atribuído ao perfil." };
  });
}
