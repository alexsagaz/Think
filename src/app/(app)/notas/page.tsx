import type { Metadata } from "next";
import { NotesBrowser, type NotesFilter } from "@/components/notes/notes-browser";
import { getAppContext } from "@/lib/app-context";
import { toAreaView } from "@/lib/calendar/views";
import { listNotes } from "@/lib/db/notes";
import { loadAreas } from "@/lib/db/routine";
import { timed } from "@/lib/perf/timing";

export const metadata: Metadata = { title: "Notas" };

const FILTERS: NotesFilter[] = ["todas", "nota", "ideia", "link", "pensamento", "arquivadas"];

/** Notas, ideias, links e pensamentos (decisão 75). */
export default async function NotasPage({ searchParams }: { searchParams: Promise<{ tipo?: string; nova?: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const sp = await searchParams;
  const tipo = sp.tipo as NotesFilter | undefined;
  const filter: NotesFilter = tipo && FILTERS.includes(tipo) ? tipo : "todas";
  const [notes, areas] = await timed("notas", () => Promise.all([listNotes(ctx.db), loadAreas(ctx.db)]));
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h1 className="text-3xl">Notas</h1>
        <p className="text-sm text-muted-foreground">Notas, ideias, links e pensamentos. Ligue a tarefas e projetos para achar depois.</p>
      </div>
      <NotesBrowser notes={notes} areas={areas.filter((a) => !a.archived).map(toAreaView)} initialFilter={filter} startCreating={sp.nova === "1"} />
    </div>
  );
}
