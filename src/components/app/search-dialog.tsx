"use client";

import { Bell, FileText, FolderKanban, ListTodo, NotebookPen, Plus, Search, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { searchAction } from "@/app/(app)/overview-actions";
import { NAV_PAGES, OPEN_CAPTURE_EVENT, OPEN_SEARCH_EVENT } from "@/components/app/app-nav";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatShortDate } from "@/lib/labels";
import { NOTE_KIND_LABEL, type NoteKind } from "@/lib/db/notes";
import type { SearchHit, SearchType } from "@/lib/db/search";
import { cn } from "@/lib/utils";

type Filter = "tudo" | "tela" | SearchType;
const FILTERS: { id: Filter; label: string }[] = [
  { id: "tudo", label: "Tudo" },
  { id: "tela", label: "Telas" },
  { id: "nota", label: "Notas" },
  { id: "tarefa", label: "Tarefas" },
  { id: "projeto", label: "Projetos" },
  { id: "lembrete", label: "Lembretes" },
];

interface Row {
  key: string;
  kind: Filter;
  label: string;
  hint: string;
  icon: LucideIcon;
  run: () => void;
}

const TYPE_ICON: Record<SearchType, LucideIcon> = { nota: FileText, tarefa: ListTodo, projeto: FolderKanban, lembrete: Bell };
const TYPE_LABEL: Record<SearchType, string> = { nota: "Nota", tarefa: "Tarefa", projeto: "Projeto", lembrete: "Lembrete" };
const STATUS_LABEL: Record<string, string> = {
  na_fila: "na fila",
  agendada: "planejada",
  concluida: "feita",
  ativo: "ativo",
  pausado: "pausado",
  concluido: "concluído",
  ideia: "ideia",
};

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function hrefOf(h: SearchHit): string {
  if (h.type === "nota") return `/notas/${h.id}`;
  if (h.type === "projeto") return `/projetos/${h.id}`;
  if (h.type === "tarefa") return `/execucao?tarefa=${h.id}`;
  return "/tarefas?aba=lembretes";
}

function hintOf(h: SearchHit): string {
  if (h.type === "nota") return h.detail && h.detail in NOTE_KIND_LABEL ? NOTE_KIND_LABEL[h.detail as NoteKind] : "Nota";
  if (h.type === "lembrete") return h.detail ? `Lembrete · ${formatShortDate(h.detail)}` : "Lembrete";
  return `${TYPE_LABEL[h.type]}${h.detail && STATUS_LABEL[h.detail] ? ` · ${STATUS_LABEL[h.detail]}` : ""}`;
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable));
}

/** Busca geral (decisão 76): telas, ações rápidas e o que está no banco. Abre com Ctrl/Cmd+K. */
export function SearchDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("tudo");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "/" && !isTyping(e.target) && !document.querySelector("[role=dialog]")) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
    };
  }, []);

  // Busca no banco com uma pausa curta; respostas atrasadas de buscas antigas são ignoradas.
  useEffect(() => {
    const text = query.trim();
    const mine = ++seq.current;
    if (!text) {
      setHits([]);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAction({ text });
      if (mine !== seq.current) return;
      setLoading(false);
      if (r.ok) {
        setHits(r.data);
        setError(null);
      } else setError(r.error);
    }, 180);
    return () => clearTimeout(t);
  }, [query]);

  const close = () => setOpen(false);
  const go = (href: string) => {
    close();
    router.push(href);
  };

  const q = fold(query.trim());
  const actions: Row[] = [
    { key: "acao:captura", kind: "tela", label: "Capturar", hint: "Ação · tecla N", icon: Plus, run: () => (close(), window.dispatchEvent(new Event(OPEN_CAPTURE_EVENT))) },
    { key: "acao:nota", kind: "tela", label: "Nova nota", hint: "Ação", icon: NotebookPen, run: () => go("/notas?nova=1") },
  ];
  const pages: Row[] = NAV_PAGES.map((p) => ({ key: `tela:${p.href}`, kind: "tela" as const, label: p.label, hint: "Tela", icon: p.icon, run: () => go(p.href) }));
  const local = [...actions, ...pages].filter((r) => !q || fold(r.label).includes(q));
  const remote: Row[] = hits.map((h) => ({ key: `${h.type}:${h.id}`, kind: h.type, label: h.title, hint: hintOf(h), icon: TYPE_ICON[h.type], run: () => go(hrefOf(h)) }));
  // Sem texto: telas e ações. Com texto: o que veio do banco primeiro, depois as telas que combinam.
  const rows = (q ? [...remote, ...local] : local).filter((r) => filter === "tudo" || r.kind === filter);
  const current = Math.min(active, Math.max(rows.length - 1, 0));

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(current + 1, rows.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(current - 1, 0));
    } else if (e.key === "Enter" && rows[current]) {
      e.preventDefault();
      rows[current].run();
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setQuery("");
          setFilter("tudo");
          setActive(0);
        }
      }}
    >
      <DialogContent className="top-[12%] translate-y-0 gap-3 p-3 sm:max-w-xl sm:p-4" showCloseButton={false}>
        <DialogTitle className="sr-only">Buscar</DialogTitle>
        <DialogDescription className="sr-only">Procure tarefas, notas, projetos, lembretes e telas.</DialogDescription>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Buscar em tudo…"
            aria-label="Buscar"
            role="combobox"
            aria-expanded="true"
            aria-controls="busca-resultados"
            aria-activedescendant={rows[current] ? `busca-${current}` : undefined}
            className="h-12 w-full rounded-2xl bg-soft pr-3 pl-10 text-base outline-none focus-visible:ring-2 focus-visible:ring-oliva-profundo"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto pb-0.5" aria-label="Filtrar">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => {
                setFilter(f.id);
                setActive(0);
              }}
              className={cn("shrink-0 rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-rule", filter === f.id ? "bg-oliva-profundo text-creme ring-oliva-profundo" : "hover:bg-soft")}
            >
              {f.label}
            </button>
          ))}
        </div>
        <ul id="busca-resultados" role="listbox" aria-label="Resultados" className="grid max-h-[55vh] gap-0.5 overflow-y-auto">
          {rows.map((r, i) => {
            const Icon = r.icon;
            return (
              <li
                key={r.key}
                id={`busca-${i}`}
                role="option"
                aria-selected={i === current}
                onMouseEnter={() => setActive(i)}
                onClick={r.run}
                className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm", i === current && "bg-soft")}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-semibold">{r.label}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{r.hint}</span>
              </li>
            );
          })}
          {rows.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              {loading ? "Procurando…" : error ? error : q ? "Nada encontrado. Que tal capturar isso?" : "Nada neste filtro."}
            </li>
          )}
        </ul>
        <p className="hidden text-xs text-muted-foreground sm:block">
          {loading && rows.length > 0 ? "Procurando… · " : ""}↑ ↓ para escolher · Enter para abrir · Esc para fechar
        </p>
      </DialogContent>
    </Dialog>
  );
}

/** Botão de busca do topo. */
export function SearchButton({ compact = false, className }: { compact?: boolean; className?: string }) {
  const openSearch = () => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
  if (compact) {
    return (
      <button type="button" onClick={openSearch} aria-label="Buscar" className={cn("grid size-10 place-items-center rounded-full bg-card ring-1 ring-rule", className)}>
        <Search className="size-5" aria-hidden />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={openSearch}
      className={cn("h-10 items-center gap-2 rounded-full border-2 bg-card px-4 text-sm text-muted-foreground hover:bg-soft", className)}
    >
      <Search className="size-4" aria-hidden />
      <span className="flex-1 text-left">Buscar…</span>
      <kbd className="rounded-md bg-soft px-1.5 py-0.5 font-sans text-[11px] font-semibold text-foreground">Ctrl K</kbd>
    </button>
  );
}
