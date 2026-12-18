import Link from "next/link";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "dia", href: "/planejamento/dia", label: "Dia" },
  { key: "semana", href: "/planejamento", label: "Semana" },
  { key: "mes", href: "/planejamento/mes", label: "Mês" },
] as const;

/** Abas do Planejar (decisão 81): Dia, Semana e Mês. */
export function PlanTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="Planejar" className="flex w-fit rounded-full bg-soft p-1">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm font-semibold",
            t.key === active ? "bg-oliva-profundo text-creme" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
