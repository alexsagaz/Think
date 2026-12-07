import {
  Cloud,
  Lightbulb,
  Link2,
  NotebookPen,
  type LucideIcon,
} from "lucide-react";
import { NOTE_KIND_LABEL, type NoteKind } from "@/lib/db/notes";
import { cn } from "@/lib/utils";

/** Cor de fundo e ícone de cada tipo de nota (texto sempre em oliva profundo, decisão 66). */
export const NOTE_KIND_STYLE: Record<
  NoteKind,
  { bg: string; icon: LucideIcon }
> = {
  nota: { bg: "bg-algodao", icon: NotebookPen },
  ideia: { bg: "bg-amarelo/60", icon: Lightbulb },
  link: { bg: "bg-broto/60", icon: Link2 },
  pensamento: { bg: "bg-laranja/30", icon: Cloud },
};

export function NoteKindBadge({
  kind,
  className,
}: {
  kind: NoteKind;
  className?: string;
}) {
  const { bg, icon: Icon } = NOTE_KIND_STYLE[kind];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
        bg,
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {NOTE_KIND_LABEL[kind]}
    </span>
  );
}

/** Escolha do tipo em botões (rádio). */
export function NoteKindPicker({
  value,
  onChange,
}: {
  value: NoteKind;
  onChange: (k: NoteKind) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Tipo" className="flex flex-wrap gap-1.5">
      {(Object.keys(NOTE_KIND_STYLE) as NoteKind[]).map((k) => {
        const { bg, icon: Icon } = NOTE_KIND_STYLE[k];
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            onClick={() => onChange(k)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-rule transition-colors",
              value === k
                ? cn(bg, "ring-2 ring-oliva-profundo")
                : "bg-card hover:bg-soft",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {NOTE_KIND_LABEL[k]}
          </button>
        );
      })}
    </div>
  );
}

/** O texto parece um endereço web? (a captura vira link automaticamente). */
export function looksLikeUrl(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim());
}
