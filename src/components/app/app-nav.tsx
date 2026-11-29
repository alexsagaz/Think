"use client";

import { CalendarDays, ClipboardList, Inbox, LayoutList, Sparkles, Sun, Timer } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/hoje", label: "Hoje", short: "Hoje", icon: Sun, also: [] as string[] },
  { href: "/calendario", label: "Calendário", short: "Agenda", icon: CalendarDays, also: [] },
  { href: "/entrada", label: "Entrada", short: "Entrada", icon: Inbox, also: [] },
  { href: "/tarefas", label: "Tarefas e projetos", short: "Tarefas", icon: ClipboardList, also: ["/projetos"] },
  { href: "/execucao", label: "Execução", short: "Foco", icon: Timer, also: [] },
  { href: "/rotinas", label: "Rotinas", short: "Rotinas", icon: LayoutList, also: [] },
  { href: "/planejamento", label: "Planejamento", short: "Planejar", icon: Sparkles, also: ["/comprometimento"] },
];

function useActive() {
  const pathname = usePathname();
  return (href: string) => {
    const link = LINKS.find((l) => l.href === href);
    return [href, ...(link?.also ?? [])].some((h) => pathname === h || pathname.startsWith(`${h}/`));
  };
}

/** Sinal discreto de "carregando" no link clicado, até a tela nova aparecer (decisão 53). */
function LinkPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={cn("size-1.5 rounded-full bg-current transition-opacity", pending ? "animate-pulse opacity-70" : "opacity-0")} />;
}

function Count({ n }: { n: number }) {
  if (!n) return null;
  return <span className="ml-0.5 rounded-full bg-secondary px-1.5 text-[10px] leading-4 text-foreground tabular-nums">{n}</span>;
}

/** Navegação do topo (computador). */
export function AppNav({ inboxCount = 0 }: { inboxCount?: number }) {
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
          {href === "/entrada" && <Count n={inboxCount} />}
          <LinkPending />
        </Link>
      ))}
    </nav>
  );
}

/** Barra inferior (celular). */
export function BottomNav({ inboxCount = 0 }: { inboxCount?: number }) {
  const isActive = useActive();
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-7 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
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
          <span className="relative">
            <Icon className={cn("size-5", isActive(href) && "text-primary")} aria-hidden />
            {href === "/entrada" && inboxCount > 0 && (
              <span className="absolute -top-1 -right-2 rounded-full bg-ink px-1 text-[9px] leading-3.5 text-paper tabular-nums">{inboxCount}</span>
            )}
          </span>
          <span className="flex items-center gap-0.5">
            {short}
            <LinkPending />
          </span>
        </Link>
      ))}
    </nav>
  );
}
