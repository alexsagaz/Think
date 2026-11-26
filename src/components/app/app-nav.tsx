"use client";

import { BarChart3, CalendarDays, ClipboardList, LayoutList, Sparkles, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/hoje", label: "Hoje", short: "Hoje", icon: Sun },
  { href: "/calendario", label: "Calendário", short: "Agenda", icon: CalendarDays },
  { href: "/fila", label: "Fila", short: "Fila", icon: ClipboardList },
  { href: "/rotinas", label: "Rotinas", short: "Rotinas", icon: LayoutList },
  { href: "/planejamento", label: "Planejamento", short: "Planejar", icon: Sparkles },
  { href: "/comprometimento", label: "Comprometimento", short: "Registro", icon: BarChart3 },
] as const;

function useActive() {
  const pathname = usePathname();
  return (href: string) => pathname === href || pathname.startsWith(`${href}/`);
}

/** Navegação do topo (computador). */
export function AppNav() {
  const isActive = useActive();
  return (
    <nav aria-label="Principal" className="hidden gap-1 md:flex">
      {LINKS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={isActive(href) ? "page" : undefined}
          className={cn(
            "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
            isActive(href) ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Barra inferior (celular). */
export function BottomNav() {
  const isActive = useActive();
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {LINKS.map(({ href, short, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={isActive(href) ? "page" : undefined}
          className={cn(
            "flex flex-col items-center gap-0.5 py-1.5 text-[10px] leading-tight",
            isActive(href) ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          <Icon className={cn("size-5", isActive(href) && "text-primary")} aria-hidden />
          {short}
        </Link>
      ))}
    </nav>
  );
}
