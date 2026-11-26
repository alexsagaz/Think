import { TriangleAlert } from "lucide-react";
import type { ConflictView } from "@/app/(app)/action-types";
import { WEEKDAY_SHORT } from "@/lib/labels";

export function ConflictList({ conflicts }: { conflicts: ConflictView[] }) {
  return (
    <div role="alert" className="rounded-md border border-tema-casa/60 bg-secondary p-3 text-sm text-ink">
      <p className="flex items-center gap-2 font-medium">
        <TriangleAlert className="size-4" aria-hidden />
        {conflicts.length === 1 ? "Este horário sobrepõe outro bloco:" : "Este horário sobrepõe outros blocos:"}
      </p>
      <ul className="mt-2 space-y-1">
        {conflicts.map((c, i) => (
          <li key={`${c.weekday}-${c.otherTitle}-${i}`}>
            <span className="font-medium">{WEEKDAY_SHORT[c.weekday]}</span>: “{c.otherTitle}” ({c.otherRange}) — sobreposição{" "}
            {c.overlap}
          </li>
        ))}
      </ul>
    </div>
  );
}
