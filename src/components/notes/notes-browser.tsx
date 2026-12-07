"use client";

import { Pin, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AreaTag } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatShortDate } from "@/lib/labels";
import { NOTE_KINDS, type NoteKind, type NoteSummary } from "@/lib/db/notes";
import { localPartsOf } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";
import { NoteFormDialog } from "./note-form-dialog";
import { NOTE_KIND_STYLE, NoteKindBadge } from "./note-kind";

export type NotesFilter = "todas" | NoteKind | "arquivadas";

const FILTERS: { id: NotesFilter; label: string }[] = [
  { id: "todas", label: "Todas" },
  { id: "nota", label: "Notas" },
  { id: "ideia", label: "Ideias" },
  { id: "link", label: "Links" },
  { id: "pensamento", label: "Pensamentos" },
  { id: "arquivadas", label: "Arquivadas" },
];

/** Sem acento e em minúsculas, para a busca da lista. */
const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Lista de notas com filtro por tipo e área e busca local (a busca geral `Ctrl/Cmd+K` vem na 1.4). */
export function NotesBrowser({
  notes,
  areas,
  initialFilter,
  startCreating = false,
}: {
  notes: NoteSummary[];
  areas: AreaView[];
  initialFilter: NotesFilter;
  /** Abre "Nova nota" logo de cara (ação rápida da busca). */
  startCreating?: boolean;
}) {
  const [filter, setFilter] = useState<NotesFilter>(initialFilter);
  const [area, setArea] = useState<string>("todas");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(startCreating);
  useEffect(() => {
    if (startCreating) setCreating(true);
  }, [startCreating]);

  const choose = (f: NotesFilter) => {
    setFilter(f);
    // Mantém o filtro no endereço (voltar e recarregar continuam no mesmo lugar), sem recarregar a tela.
    const url = new URL(window.location.href);
    url.searchParams.delete("nova");
    if (f === "todas") url.searchParams.delete("tipo");
    else url.searchParams.set("tipo", f);
    window.history.replaceState(null, "", url);
  };

  const q = fold(query.trim());
  const shown = notes.filter((n) => {
    if (filter === "arquivadas" ? !n.archived : n.archived) return false;
    if (filter !== "todas" && filter !== "arquivadas" && n.kind !== filter)
      return false;
    if (area !== "todas" && n.areaId !== area) return false;
    return !q || fold(`${n.title} ${n.excerpt} ${n.url ?? ""}`).includes(q);
  });
  const counts = Object.fromEntries(
    NOTE_KINDS.map((k) => [
      k,
      notes.filter((n) => !n.archived && n.kind === k).length,
    ]),
  ) as Record<NoteKind, number>;
  const areaOf = (id: string | null) => areas.find((a) => a.id === id) ?? null;
  const usedAreas = areas.filter((a) => notes.some((n) => n.areaId === a.id));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Procurar nas notas"
            aria-label="Procurar nas notas"
            className="rounded-full pl-9"
          />
        </div>
        <Button
          onClick={() => setCreating(true)}
          className="bg-framboesa text-white hover:bg-framboesa/90"
        >
          <Plus /> Nova nota
        </Button>
      </div>

      <div
        className="flex flex-wrap gap-1.5"
        role="tablist"
        aria-label="Tipo de nota"
      >
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => choose(f.id)}
            className={cn(
              "rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-rule",
              filter === f.id
                ? "bg-oliva-profundo text-creme ring-oliva-profundo"
                : "bg-card hover:bg-soft",
            )}
          >
            {f.label}
            {f.id !== "todas" && f.id !== "arquivadas" && counts[f.id] > 0 && (
              <span className="ml-1 tabular-nums opacity-70">
                {counts[f.id]}
              </span>
            )}
          </button>
        ))}
      </div>

      {usedAreas.length > 0 && (
        <div className="flex flex-wrap gap-1 text-sm" aria-label="Área">
          {[{ id: "todas", name: "Todas as áreas" }, ...usedAreas].map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={area === a.id}
              onClick={() => setArea(a.id)}
              className={cn(
                "rounded-full border px-2.5 py-0.5",
                area === a.id
                  ? "border-oliva-profundo bg-soft font-semibold"
                  : "text-muted-foreground",
              )}
            >
              {a.name}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <p className="rounded-3xl bg-card px-4 py-10 text-center text-sm text-muted-foreground ring-1 ring-rule">
          {notes.length === 0
            ? "Nenhuma nota ainda. Use “Nova nota” ou a captura (tecla N)."
            : q
              ? "Nada encontrado com essa busca."
              : filter === "arquivadas"
                ? "Nenhuma nota arquivada."
                : "Nada neste filtro."}
        </p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((n) => (
            <li key={n.id}>
              <Link
                href={`/notas/${n.id}`}
                className={cn(
                  "flex h-full flex-col gap-2 rounded-3xl p-4 ring-1 ring-rule transition-transform hover:-translate-y-0.5 focus-visible:outline-2",
                  n.archived
                    ? "bg-card opacity-75"
                    : NOTE_KIND_STYLE[n.kind].bg,
                )}
              >
                <span className="flex items-center gap-2">
                  <NoteKindBadge kind={n.kind} className="bg-card/70" />
                  {n.pinned && <Pin className="size-3.5" aria-label="Fixada" />}
                  <span className="ml-auto text-xs tabular-nums opacity-70">
                    {formatShortDate(localPartsOf(n.updatedAt).date)}
                  </span>
                </span>
                <span className="line-clamp-2 text-lg leading-snug font-extrabold break-words">
                  {n.title}
                </span>
                {n.kind === "link" && n.url && (
                  <span className="truncate text-xs underline decoration-framboesa underline-offset-2">
                    {n.url.replace(/^https?:\/\//i, "")}
                  </span>
                )}
                {n.excerpt && (
                  <span className="line-clamp-3 text-sm break-words opacity-80">
                    {n.excerpt}
                  </span>
                )}
                <span className="mt-auto">
                  <AreaTag area={areaOf(n.areaId)} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <NoteFormDialog
        open={creating}
        onOpenChange={setCreating}
        areas={areas}
        initialKind={
          filter === "todas" || filter === "arquivadas" ? "nota" : filter
        }
        openAfter
      />
    </div>
  );
}
