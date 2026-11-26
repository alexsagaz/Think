"use client";

import { AREA_CLASSES } from "@/components/calendar/block-style";
import type { AreaView } from "@/components/calendar/types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** Ponto discreto com a cor da área. */
export function AreaDot({ area, className }: { area: AreaView | null | undefined; className?: string }) {
  if (!area) return null;
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", AREA_CLASSES[area.color].dot, className)} title={area.name} aria-hidden />;
}

/** Nome da área com o ponto. */
export function AreaTag({ area }: { area: AreaView | null | undefined }) {
  if (!area) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <AreaDot area={area} />
      {area.icon ? `${area.icon} ` : ""}
      {area.name}
    </span>
  );
}

/** Seletor de área (valor "none" = sem área). */
export function AreaSelect({
  areas,
  value,
  onChange,
  label = "Área",
  size,
}: {
  areas: AreaView[];
  value: string | null;
  onChange: (v: string | null) => void;
  label?: string;
  size?: "sm" | "default";
}) {
  return (
    <Select value={value ?? "none"} onValueChange={(v) => onChange(v === "none" ? null : v)}>
      <SelectTrigger className="w-full" size={size} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Sem área</SelectItem>
        {areas.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            <AreaDot area={a} /> {a.icon ? `${a.icon} ` : ""}
            {a.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
