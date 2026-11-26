import { ArrowUpDown, CalendarRange, Eye, Lock, type LucideIcon } from "lucide-react";
import type { BlockKind, Theme } from "@/lib/scheduler/types";

/** Cor por tema (classes literais para o Tailwind encontrar). */
export const THEME_CLASSES: Record<Theme, { tint: string; bar: string; dot: string }> = {
  conteudo: { tint: "bg-tema-conteudo/15", bar: "border-l-tema-conteudo", dot: "bg-tema-conteudo" },
  artesanato: { tint: "bg-tema-artesanato/15", bar: "border-l-tema-artesanato", dot: "bg-tema-artesanato" },
  edicao: { tint: "bg-tema-edicao/15", bar: "border-l-tema-edicao", dot: "bg-tema-edicao" },
  hobby: { tint: "bg-tema-hobby/15", bar: "border-l-tema-hobby", dot: "bg-tema-hobby" },
  estudos: { tint: "bg-tema-estudos/15", bar: "border-l-tema-estudos", dot: "bg-tema-estudos" },
  casa: { tint: "bg-tema-casa/20", bar: "border-l-tema-casa", dot: "bg-tema-casa" },
  pessoal: { tint: "bg-tema-pessoal/15", bar: "border-l-tema-pessoal", dot: "bg-tema-pessoal" },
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
export function blockClasses(kind: BlockKind, theme: Theme | null): string {
  const bar = theme ? `border-l-[3px] ${THEME_CLASSES[theme].bar}` : "border-l-[3px] border-l-stone-300";
  if (kind === "referencia_visual") {
    return "border border-dashed border-rule bg-transparent text-muted-foreground";
  }
  if (kind === "ancora_fixa") {
    return `border border-rule bg-paper/60 text-ink/80 ${theme ? bar : ""}`;
  }
  const edge = kind === "remanejavel_semana" ? "border-dashed" : "border-solid";
  return `border ${edge} border-rule bg-card text-ink ${bar}`;
}
