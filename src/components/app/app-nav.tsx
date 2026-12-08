"use client";

import { CalendarDays, CircleDot, FolderKanban, Heart, Inbox, LayoutDashboard, LayoutList, ListChecks, LogOut, type LucideIcon, Map as MapIcon, Menu, NotebookPen, Plus, Sun, Timer } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { signOutAction } from "@/app/entrar/actions";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Evento que abre a captura a partir de qualquer lugar (ex.: botão central da barra do celular). */
export const OPEN_CAPTURE_EVENT = "captura:abrir";
/** Evento que abre a busca (Ctrl/Cmd+K) a partir de qualquer lugar. */
export const OPEN_SEARCH_EVENT = "busca:abrir";

interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Cor do núcleo (ponto ao lado do nome). */
  dot?: string;
  match: (path: string, aba: string | null) => boolean;
}

interface NavGroup {
  title: string | null;
  links: NavLink[];
}

const starts = (path: string, h: string) => path === h || path.startsWith(`${h}/`);

// Só entram telas que já funcionam (decisão 26). Os núcleos novos aparecem quando existirem.
const GROUPS: NavGroup[] = [
  {
    title: null,
    links: [
      { href: "/visao-geral", label: "Visão geral", icon: LayoutDashboard, match: (p) => starts(p, "/visao-geral") },
      { href: "/entrada", label: "Caixa de entrada", icon: Inbox, match: (p) => starts(p, "/entrada") },
    ],
  },
  {
    title: "Dia a dia",
    links: [
      { href: "/hoje", label: "Hoje", icon: Sun, dot: "bg-amarelo", match: (p) => starts(p, "/hoje") },
      { href: "/calendario", label: "Agenda", icon: CalendarDays, dot: "bg-amarelo", match: (p) => starts(p, "/calendario") },
      { href: "/tarefas", label: "Tarefas e listas", icon: ListChecks, dot: "bg-amarelo", match: (p, aba) => starts(p, "/tarefas") && aba !== "projetos" },
      { href: "/planejamento", label: "Planejar", icon: MapIcon, dot: "bg-amarelo", match: (p) => starts(p, "/planejamento") || starts(p, "/comprometimento") },
      { href: "/execucao", label: "Foco", icon: Timer, dot: "bg-amarelo", match: (p) => starts(p, "/execucao") },
      { href: "/rotinas", label: "Rotina", icon: LayoutList, dot: "bg-amarelo", match: (p) => starts(p, "/rotinas") },
    ],
  },
  {
    title: "Criar",
    links: [
      {
        href: "/tarefas?aba=projetos",
        label: "Projetos",
        icon: FolderKanban,
        dot: "bg-laranja",
        match: (p, aba) => starts(p, "/projetos") || (starts(p, "/tarefas") && aba === "projetos"),
      },
    ],
  },
  {
    title: "Segundo cérebro",
    links: [{ href: "/notas", label: "Notas", icon: NotebookPen, dot: "bg-broto", match: (p) => starts(p, "/notas") }],
  },
  {
    title: "Vida",
    links: [
      { href: "/humor", label: "Humor", icon: Heart, dot: "bg-algodao", match: (p) => starts(p, "/humor") },
      { href: "/roda-da-vida", label: "Roda da vida", icon: CircleDot, dot: "bg-algodao", match: (p) => starts(p, "/roda-da-vida") },
    ],
  },
];

const ALL_LINKS = GROUPS.flatMap((g) => g.links);

/** Telas do app para a busca (Ctrl/Cmd+K). */
export const NAV_PAGES = ALL_LINKS.map(({ href, label, icon }) => ({ href, label, icon }));

function useActive() {
  const pathname = usePathname();
  const aba = useSearchParams().get("aba");
  return (link: NavLink) => link.match(pathname, aba);
}

/** Sinal discreto de "carregando" no link clicado, até a tela nova aparecer (decisão 53). */
function LinkPending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full bg-current transition-opacity", pending ? "animate-pulse opacity-70" : "opacity-0")} />;
}

function Badge({ n, className }: { n: number; className?: string }) {
  if (!n) return null;
  return <span className={cn("rounded-full bg-chiclete px-2 text-xs leading-5 font-extrabold text-oliva-profundo tabular-nums", className)}>{n}</span>;
}

/** Vasinho com carinha (ilustração própria, sem imagem externa). */
function Sprout({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 110" className={className} aria-hidden>
      <path d="M60 62 C60 40 60 30 60 18" stroke="#7A840B" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M60 40 C40 40 30 26 34 14 C50 14 60 26 60 40Z" fill="#BAC841" />
      <path d="M60 32 C76 34 90 22 88 8 C72 8 60 18 60 32Z" fill="#BAC841" />
      <path d="M30 60 H90 L84 100 Q83 106 77 106 H43 Q37 106 36 100Z" fill="#FB78A5" />
      <rect x="26" y="54" width="68" height="12" rx="6" fill="#E0245E" />
      <circle cx="50" cy="82" r="3.2" fill="#2B3A0E" />
      <circle cx="70" cy="82" r="3.2" fill="#2B3A0E" />
      <path d="M55 89 Q60 94 65 89" stroke="#2B3A0E" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <ellipse cx="43" cy="89" rx="5" ry="3" fill="#FFC8D7" />
      <ellipse cx="77" cy="89" rx="5" ry="3" fill="#FFC8D7" />
      <path d="M100 30 l3 7 7 3 -7 3 -3 7 -3-7 -7-3 7-3z" fill="#FFC21A" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <g fill="#FB78A5">
        <circle cx="20" cy="10" r="7" />
        <circle cx="29.5" cy="17" r="7" />
        <circle cx="26" cy="28" r="7" />
        <circle cx="14" cy="28" r="7" />
        <circle cx="10.5" cy="17" r="7" />
      </g>
      <circle cx="20" cy="20" r="6" fill="#FFC21A" />
    </svg>
  );
}

/** Barra lateral (computador), agrupada por núcleo. */
export function SideNav({ inboxCount = 0, email }: { inboxCount?: number; email: string | null }) {
  const isActive = useActive();
  return (
    <aside className="sticky top-3 hidden h-[calc(100dvh-1.5rem)] w-64 shrink-0 flex-col rounded-[28px] bg-side p-4 text-creme lg:flex">
      <Link href="/visao-geral" className="mb-3 flex items-center gap-2.5 px-2 text-xl font-extrabold tracking-tight">
        <Logo className="size-8" />
        meu OS
      </Link>
      <nav aria-label="Principal" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {GROUPS.map((g, gi) => (
          <div key={gi} className="flex flex-col gap-0.5">
            {g.title && <div className="mt-3 mb-0.5 px-3 text-xs font-semibold text-[#cfd6a6]">{g.title}</div>}
            {g.links.map((l) => {
              const on = isActive(l);
              const Icon = l.icon;
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-2xl px-3 py-2 text-[15px] transition-colors",
                    on ? "bg-creme font-bold text-oliva-profundo" : "font-medium hover:bg-white/10",
                  )}
                >
                  <Icon className="size-[18px] shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{l.label}</span>
                  <LinkPending />
                  {l.href === "/entrada" ? <Badge n={inboxCount} /> : l.dot && <span aria-hidden className={cn("size-2 rounded-full", l.dot)} />}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="mt-3 grid grid-cols-[64px_1fr] items-center gap-2 rounded-[20px] bg-[#3a4c16] p-3 text-[13px] leading-snug">
        <Sprout className="h-14 w-16" />
        <span>Parcial também é avanço.</span>
      </div>
      <form action={signOutAction} className="mt-2 flex items-center gap-2 px-2 text-xs text-[#cfd6a6]">
        <span className="min-w-0 flex-1 truncate">{email}</span>
        <button type="submit" className="flex items-center gap-1 rounded-full px-2 py-1 hover:bg-white/10" aria-label="Sair">
          <LogOut className="size-3.5" aria-hidden /> Sair
        </button>
      </form>
    </aside>
  );
}

const BOTTOM = ["/visao-geral", "/hoje", "/notas"] as const;

/** Barra inferior (celular), como no protótipo: Início, Hoje, captura no centro, Notas e "Mais". */
export function BottomNav({ inboxCount = 0 }: { inboxCount?: number }) {
  const isActive = useActive();
  const [more, setMore] = useState(false);
  const main = BOTTOM.map((h) => ALL_LINKS.find((l) => l.href === h)!);
  const rest = ALL_LINKS.filter((l) => !BOTTOM.includes(l.href as (typeof BOTTOM)[number]));
  const item = (l: NavLink, short: string) => {
    const on = isActive(l);
    const Icon = l.icon;
    return (
      <Link
        key={l.href}
        href={l.href}
        aria-current={on ? "page" : undefined}
        className={cn("flex flex-col items-center gap-0.5 rounded-2xl px-2 py-1.5 text-[11px] leading-tight", on ? "bg-white/15 font-bold" : "opacity-90")}
      >
        <Icon className="size-5" aria-hidden />
        <span className="flex items-center gap-0.5">
          {short}
          <LinkPending />
        </span>
      </Link>
    );
  };
  return (
    <>
      <nav
        aria-label="Principal"
        className="fixed inset-x-3 bottom-[calc(0.6rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-5 items-center rounded-3xl bg-side p-1.5 text-creme shadow-lg lg:hidden"
      >
        {item(main[0]!, "Início")}
        {item(main[1]!, "Hoje")}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(OPEN_CAPTURE_EVENT))}
          className="mx-auto -mt-5 grid size-13 place-items-center rounded-[18px] bg-framboesa text-white shadow-md"
          aria-label="Capturar"
        >
          <Plus className="size-6" aria-hidden />
        </button>
        {item(main[2]!, "Notas")}
        <button type="button" onClick={() => setMore(true)} className="relative flex flex-col items-center gap-0.5 px-2 py-1.5 text-[11px] leading-tight" aria-label="Mais telas">
          <Menu className="size-5" aria-hidden />
          Mais
          {inboxCount > 0 && <Badge n={inboxCount} className="absolute -top-0.5 right-1 px-1.5 text-[10px] leading-4" />}
        </button>
      </nav>
      <Dialog open={more} onOpenChange={setMore}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Mais telas</DialogTitle>
          </DialogHeader>
          <div className="grid gap-1">
            {rest.map((l) => {
              const Icon = l.icon;
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setMore(false)}
                  aria-current={isActive(l) ? "page" : undefined}
                  className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5", isActive(l) ? "bg-soft font-bold" : "hover:bg-soft")}
                >
                  <Icon className="size-5" aria-hidden />
                  <span className="flex-1">{l.label}</span>
                  {l.href === "/entrada" && <Badge n={inboxCount} />}
                </Link>
              );
            })}
            <form action={signOutAction}>
              <button type="submit" className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-muted-foreground hover:bg-soft">
                <LogOut className="size-5" aria-hidden /> Sair
              </button>
            </form>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
