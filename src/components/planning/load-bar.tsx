import { formatMinutes } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Medidor discreto de carga (planejado × tempo dos blocos). */
export function LoadBar({ planned, capacity, compact = false }: { planned: number; capacity: number; compact?: boolean }) {
  const ratio = capacity ? planned / capacity : planned ? 1.2 : 0;
  const over = planned > capacity;
  return (
    <div className="grid gap-1">
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary" role="meter" aria-valuemin={0} aria-valuemax={capacity} aria-valuenow={planned} aria-label="Carga do dia">
        <div className={cn("h-full rounded-full", over ? "bg-area-terracota" : "bg-ink/50")} style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
      </div>
      {!compact && (
        <span className={cn("text-xs tabular-nums", over ? "text-area-terracota" : "text-muted-foreground")}>
          {formatMinutes(planned)} de {formatMinutes(capacity)} nos blocos{over ? " · passou da capacidade" : ""}
        </span>
      )}
    </div>
  );
}
