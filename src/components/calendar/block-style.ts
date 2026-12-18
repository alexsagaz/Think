import { ArrowUpDown, CalendarRange, Eye, Lock, type LucideIcon } from "lucide-react";
import { colorHex } from "@/lib/colors";
import type { AreaColor, BlockKind } from "@/lib/scheduler/types";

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
  const bar = color ? "border-l-[3px]" : "border-l-[3px] border-l-stone-300";
  if (kind === "referencia_visual") {
    return "border border-dashed border-rule bg-transparent text-muted-foreground";
  }
  if (kind === "ancora_fixa") {
    return `border border-rule bg-paper/60 text-ink/80 ${color ? bar : ""}`;
  }
  const edge = kind === "remanejavel_semana" ? "border-dashed" : "border-solid";
  return `border ${edge} border-rule bg-card text-ink ${bar}`;
}

/** Cor do fio lateral do bloco (cores personalizadas não cabem em classes do Tailwind). */
export function blockStyle(kind: BlockKind, color: AreaColor | null): { borderLeftColor?: string } {
  if (!color || kind === "referencia_visual") return {};
  return { borderLeftColor: colorHex(color) };
}
