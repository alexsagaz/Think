"use client";

import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { colorHex, colorLabel, isPaletteName, PALETTE, PALETTE_NAMES } from "@/lib/colors";
import { cn } from "@/lib/utils";

/** Bolinha com a cor (paleta ou personalizada). */
export function ColorDot({ color, className, title }: { color: string | null | undefined; className?: string; title?: string }) {
  return <span className={cn("inline-block size-2.5 shrink-0 rounded-full", className)} style={{ backgroundColor: colorHex(color) }} title={title} aria-hidden />;
}

/**
 * Escolha de cor (decisão 79): a paleta em bolinhas e uma cor personalizada.
 * Com `allowNone`, dá para ficar sem cor (o projeto usa a da área).
 */
export function ColorPicker({
  value,
  onChange,
  allowNone = false,
  noneLabel = "Sem cor",
}: {
  value: string | null;
  onChange: (c: string | null) => void;
  allowNone?: boolean;
  noneLabel?: string;
}) {
  const custom = value && !isPaletteName(value) ? value : null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-2" aria-label={`Cor: ${value ? colorLabel(value) : noneLabel}. Trocar`}>
          {value ? <ColorDot color={value} className="size-3.5" /> : <span className="size-3.5 rounded-full border border-dashed border-muted-foreground" aria-hidden />}
          <span className="max-w-28 truncate">{value ? colorLabel(value).replace(/^Personalizada.*/, "Personalizada") : noneLabel}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3" align="start">
        <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="Paleta">
          {PALETTE_NAMES.map((name) => (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={value === name}
              aria-label={PALETTE[name].label}
              title={PALETTE[name].label}
              onClick={() => onChange(name)}
              className={cn("grid size-7 place-items-center rounded-full ring-offset-2 transition", value === name ? "ring-2 ring-oliva-profundo" : "hover:scale-110")}
              style={{ backgroundColor: PALETTE[name].hex }}
            >
              {value === name && <Check className="size-3.5 text-white mix-blend-difference" aria-hidden />}
            </button>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="color"
            value={custom ?? colorHex(value)}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            className="size-8 cursor-pointer rounded-md border bg-transparent p-0.5"
            aria-label="Cor personalizada"
          />
          <span>{custom ? `Personalizada ${custom.toUpperCase()}` : "Escolher outra cor"}</span>
        </label>
        {allowNone && (
          <Button type="button" variant="ghost" size="sm" className="mt-2 w-full" onClick={() => onChange(null)}>
            {noneLabel}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
