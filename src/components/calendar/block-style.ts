import { ArrowUpDown, CalendarRange, Eye, Lock, type LucideIcon } from "lucide-react";
import type { AreaColor, BlockKind } from "@/lib/scheduler/types";

/** Classes por cor de área (literais para o Tailwind encontrar). */
export const AREA_CLASSES: Record<AreaColor, { dot: string; bar: string; text: string }> = {
  terracota: { dot: "bg-area-terracota", bar: "border-l-area-terracota", text: "text-area-terracota" },
  salvia: { dot: "bg-area-salvia", bar: "border-l-area-salvia", text: "text-area-salvia" },
  ocre: { dot: "bg-area-ocre", bar: "border-l-area-ocre", text: "text-area-ocre" },
  ameixa: { dot: "bg-area-ameixa", bar: "border-l-area-ameixa", text: "text-area-ameixa" },
  ardosia: { dot: "bg-area-ardosia", bar: "border-l-area-ardosia", text: "text-area-ardosia" },
  petroleo: { dot: "bg-area-petroleo", bar: "border-l-area-petroleo", text: "text-area-petroleo" },
  rosa: { dot: "bg-area-rosa", bar: "border-l-area-rosa", text: "text-area-rosa" },
  areia: { dot: "bg-area-areia", bar: "border-l-area-areia", text: "text-area-areia" },
  musgo: { dot: "bg-area-musgo", bar: "border-l-area-musgo", text: "text-area-musgo" },
};

export const AREA_COLOR_LABEL: Record<AreaColor, string> = {
  terracota: "Terracota",
  salvia: "Sálvia",
  ocre: "Ocre",
  ameixa: "Ameixa",
  ardosia: "Ardósia",
  petroleo: "Petróleo",
  rosa: "Rosa antigo",
  areia: "Areia",
  musgo: "Musgo",
};

export const KIND_ICON: Record<BlockKind, LucideIcon> = {
  ancora_fixa: Lock,
  referencia_visual: Eye,
  remanejavel_dia: ArrowUpDown,
  remanejavel_semana: CalendarRange,
};

/**
 * Estilo do cartão ("caderno de ateliê"): papel com traço fino, sem fundo colorido.
 * O tipo define o traço; a área aparece só como um fio na lateral.
 */
export function blockClasses(kind: BlockKind, color: AreaColor | null): string {
  const bar = color ? `border-l-[3px] ${AREA_CLASSES[color].bar}` : "border-l-[3px] border-l-stone-300";
  if (kind === "referencia_visual") {
    return "border border-dashed border-rule bg-transparent text-muted-foreground";
  }
  if (kind === "ancora_fixa") {
    return `border border-rule bg-paper/60 text-ink/80 ${color ? bar : ""}`;
  }
  const edge = kind === "remanejavel_semana" ? "border-dashed" : "border-solid";
  return `border ${edge} border-rule bg-card text-ink ${bar}`;
}
