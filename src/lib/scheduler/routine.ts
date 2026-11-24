import { findOverlaps, overlapsWith } from "./overlap";
import type { Routine, RoutineBlock, RoutineProfile, Weekday } from "./types";
import { WEEKDAYS } from "./types";

/** Perfil responsável por um dia da semana (ou `null` se o dia está sem perfil). */
export function profileForWeekday(profiles: readonly RoutineProfile[], weekday: Weekday): RoutineProfile | null {
  return profiles.find((profile) => profile.weekdays.includes(weekday)) ?? null;
}

/**
 * Dias em que o bloco realmente vale: os dias escolhidos no bloco (ou todos do
 * perfil, se `weekdays` for null), restritos aos dias atribuídos ao perfil.
 */
export function effectiveWeekdays(block: Pick<RoutineBlock, "weekdays">, profile: Pick<RoutineProfile, "weekdays">): Weekday[] {
  const chosen = block.weekdays ?? profile.weekdays;
  return WEEKDAYS.filter((day) => chosen.includes(day) && profile.weekdays.includes(day));
}

/** Blocos ativos de um dia da semana, ordenados por início. */
export function blocksForWeekday(routine: Routine, weekday: Weekday): RoutineBlock[] {
  const profile = profileForWeekday(routine.profiles, weekday);
  if (!profile) return [];
  return routine.blocks
    .filter((block) => block.profileId === profile.id && block.active)
    .filter((block) => effectiveWeekdays(block, profile).includes(weekday))
    .sort((a, b) => a.start - b.start || a.end - b.end || a.title.localeCompare(b.title));
}

export interface RoutineConflict {
  weekday: Weekday;
  blockId: string;
  otherBlockId: string;
  start: number;
  end: number;
}

/** Todas as sobreposições existentes no modelo semanal, por dia. */
export function findRoutineConflicts(routine: Routine): RoutineConflict[] {
  return WEEKDAYS.flatMap((weekday) =>
    findOverlaps(blocksForWeekday(routine, weekday)).map((o) => ({
      weekday,
      blockId: o.a,
      otherBlockId: o.b,
      start: o.start,
      end: o.end,
    })),
  );
}

/**
 * Conflitos que uma alteração (ou criação) de bloco geraria.
 * O candidato substitui o bloco de mesmo id; os demais permanecem como estão.
 */
export function conflictsForBlockChange(routine: Routine, candidate: RoutineBlock): RoutineConflict[] {
  const profile = routine.profiles.find((p) => p.id === candidate.profileId);
  if (!profile || !candidate.active) return [];
  const others: Routine = {
    profiles: routine.profiles,
    blocks: routine.blocks.filter((block) => block.id !== candidate.id),
  };
  return effectiveWeekdays(candidate, profile).flatMap((weekday) =>
    overlapsWith(candidate, blocksForWeekday(others, weekday)).map((o) => ({
      weekday,
      blockId: candidate.id,
      otherBlockId: o.b,
      start: o.start,
      end: o.end,
    })),
  );
}

/** Verifica se cada dia da semana pertence a exatamente um perfil. */
export function weekdayAssignmentIssues(profiles: readonly RoutineProfile[]): { missing: Weekday[]; duplicated: Weekday[] } {
  const missing: Weekday[] = [];
  const duplicated: Weekday[] = [];
  for (const day of WEEKDAYS) {
    const count = profiles.filter((p) => p.weekdays.includes(day)).length;
    if (count === 0) missing.push(day);
    if (count > 1) duplicated.push(day);
  }
  return { missing, duplicated };
}
