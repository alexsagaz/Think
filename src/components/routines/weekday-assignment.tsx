"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { assignWeekdayAction } from "@/app/(app)/actions";
import type { ProfileView } from "@/components/calendar/types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WEEKDAY_LONG, WEEKDAY_SHORT } from "@/lib/labels";
import { WEEKDAYS } from "@/lib/scheduler/types";

export function WeekdayAssignment({ profiles }: { profiles: ProfileView[] }) {
  const [pending, startTransition] = useTransition();

  const assign = (weekday: (typeof WEEKDAYS)[number], profileId: string) => {
    startTransition(async () => {
      const result = await assignWeekdayAction({ weekday, profileId });
      if (result.ok) toast.success(`${WEEKDAY_LONG[weekday]}: perfil atualizado.`);
      else toast.error(result.error ?? "Não foi possível atribuir o dia.");
    });
  };

  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border bg-card p-3 sm:grid-cols-4 lg:grid-cols-7">
      {WEEKDAYS.map((day) => {
        const current = profiles.find((p) => p.weekdays.includes(day));
        return (
          <label key={day} className="grid min-w-0 gap-1 text-sm">
            <span className="font-serif text-base">{WEEKDAY_SHORT[day]}</span>
            <Select value={current?.id ?? ""} onValueChange={(v) => assign(day, v)} disabled={pending}>
              <SelectTrigger size="sm" className="w-full min-w-0" aria-label={`Perfil de ${WEEKDAY_LONG[day]}`}>
                <SelectValue placeholder="Sem perfil" />
              </SelectTrigger>
              <SelectContent>
                {profiles.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        );
      })}
    </div>
  );
}
