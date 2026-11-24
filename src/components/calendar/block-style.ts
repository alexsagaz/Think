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

/** Estilo do cartão: o tipo define a forma; o tema define a cor. */
export function blockClasses(kind: BlockKind, theme: Theme | null): string {
  if (kind === "referencia_visual") {
    return "border border-dashed border-stone-400/70 bg-background/60 text-muted-foreground";
  }
  // A cor da barra lateral vem por último para não ser sobrescrita pela borda geral.
  if (kind === "ancora_fixa") {
    const color = theme ? `${THEME_CLASSES[theme].tint} border-l-4 ${THEME_CLASSES[theme].bar}` : "bg-stone-200/80";
    return `border border-stone-300 text-stone-800 ${color}`;
  }
  const t = theme ? THEME_CLASSES[theme] : null;
  const color = t ? `${t.tint} ${t.bar}` : "bg-stone-100 border-l-stone-400";
  const edge = kind === "remanejavel_semana" ? "border-dashed" : "border-solid";
  return `border ${edge} border-stone-300 border-l-4 text-stone-900 ${color}`;
}
