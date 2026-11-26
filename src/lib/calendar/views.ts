import type { AreaView, BlockView, DayColumnView, ProfileView } from "@/components/calendar/types";
import type { ProjectedDay } from "@/lib/scheduler/projection";
import { effectiveWeekdays } from "@/lib/scheduler/routine";
import type { Area, Routine, RoutineBlock, RoutineProfile } from "@/lib/scheduler/types";

export function toProfileView(profile: RoutineProfile): ProfileView {
  return { id: profile.id, key: profile.key, name: profile.name, weekdays: profile.weekdays };
}

export function toAreaView(area: Area): AreaView {
  return { id: area.id, name: area.name, color: area.color, icon: area.icon };
}

export function areaViewOf(areaId: string | null, areas: readonly Area[] | undefined): AreaView | null {
  const a = areaId ? areas?.find((x) => x.id === areaId) : undefined;
  return a ? toAreaView(a) : null;
}

export function toBlockView(block: RoutineBlock, routine: Routine): BlockView {
  const profile = routine.profiles.find((p) => p.id === block.profileId);
  return {
    id: block.id,
    profileId: block.profileId,
    title: block.title,
    weekdays: block.weekdays,
    appliesTo: profile ? effectiveWeekdays(block, profile) : [],
    start: block.start,
    end: block.end,
    kind: block.kind,
    theme: block.theme,
    areaId: block.areaId,
    area: areaViewOf(block.areaId, routine.areas),
    energyLevel: block.energyLevel,
    acceptsTasks: block.acceptsTasks,
    active: block.active,
    notes: block.notes,
    isHabit: block.isHabit,
  };
}

export function toDayColumns(days: ProjectedDay[], routine: Routine, today: string): DayColumnView[] {
  return days.map((day) => ({
    date: day.date,
    weekday: day.weekday,
    profile: day.profile ? toProfileView(day.profile) : null,
    isToday: day.date === today,
    blocks: day.items.map((item) => toBlockView(item.block, routine)),
  }));
}
