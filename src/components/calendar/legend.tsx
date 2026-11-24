import { KIND_DESCRIPTION, KIND_LABEL, THEME_LABEL } from "@/lib/labels";
import { BLOCK_KINDS, THEMES } from "@/lib/scheduler/types";
import { cn } from "@/lib/utils";
import { blockClasses, KIND_ICON, THEME_CLASSES } from "./block-style";

export function CalendarLegend({ className }: { className?: string }) {
  return (
    <details className={cn("rounded-lg border bg-card px-3 py-2 text-sm", className)}>
      <summary className="cursor-pointer select-none font-medium text-muted-foreground">Legenda</summary>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <ul className="space-y-1.5">
          {BLOCK_KINDS.map((kind) => {
            const Icon = KIND_ICON[kind];
            return (
              <li key={kind} className="flex items-center gap-2">
                <span className={cn("flex h-5 w-8 items-center justify-center rounded", blockClasses(kind, null))}>
                  <Icon className="size-3" aria-hidden />
                </span>
                <span>
                  <strong className="font-medium">{KIND_LABEL[kind]}</strong>{" "}
                  <span className="text-muted-foreground">— {KIND_DESCRIPTION[kind]}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <ul className="flex flex-wrap content-start gap-x-4 gap-y-1.5">
          {THEMES.map((theme) => (
            <li key={theme} className="flex items-center gap-1.5">
              <span className={cn("size-3 rounded-full", THEME_CLASSES[theme].dot)} aria-hidden />
              {THEME_LABEL[theme]}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
