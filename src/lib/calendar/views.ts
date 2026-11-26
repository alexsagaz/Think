import type { BlockView, DayColumnView, ProfileView } from "@/components/calendar/types";
import type { ProjectedDay } from "@/lib/scheduler/projection";
import { effectiveWeekdays } from "@/lib/scheduler/routine";
import type { Routine, RoutineBlock, RoutineProfile } from "@/lib/scheduler/types";

export function toProfileView(profile: RoutineProfile): ProfileView {
  return { id: profile.id, key: profile.key, name: profile.name, weekdays: profile.weekdays };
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
