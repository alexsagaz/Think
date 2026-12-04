import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LinksPanel, type LinkedView, type RefOption } from "@/components/notes/links-panel";
import { NoteEditor } from "@/components/notes/note-editor";
import { getAppContext } from "@/lib/app-context";
import { toAreaView } from "@/lib/calendar/views";
import { getNote, listLinks, listNotes } from "@/lib/db/notes";
import { loadAreas } from "@/lib/db/routine";
import { listProjects, listTasks } from "@/lib/db/tasks";
import { timed } from "@/lib/perf/timing";
import { z } from "zod";

export const metadata: Metadata = { title: "Nota" };

export default async function NotaPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [note, links, notes, tasks, projects, areas] = await timed("nota", () =>
    Promise.all([
      getNote(ctx.db, id),
      listLinks(ctx.db, { type: "nota", id }),
      listNotes(ctx.db),
      listTasks(ctx.db, ["na_fila", "agendada", "concluida"]),
      listProjects(ctx.db),
      loadAreas(ctx.db),
    ]),
  );
  if (!note) notFound();

  const options: RefOption[] = [
    ...notes.map((n) => ({ type: "nota" as const, id: n.id, title: n.title, muted: n.archived })),
    ...tasks.map((t) => ({ type: "tarefa" as const, id: t.id, title: t.title, muted: t.status === "concluida" })),
    ...projects.map((p) => ({ type: "projeto" as const, id: p.id, title: p.name, muted: p.archived || p.status === "concluido" })),
  ];
  const byKey = new Map(options.map((o) => [`${o.type}:${o.id}`, o]));
  const linked: LinkedView[] = links.flatMap((l) => {
    const o = byKey.get(`${l.type}:${l.id}`);
    // Tarefa cancelada não está na lista de opções; ela some da vista, mas a ligação continua no banco.
    return o ? [{ ...o, linkId: l.linkId }] : [];
  });

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4">
      <Link href="/notas" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Notas
      </Link>
      <NoteEditor key={note.id} note={note} areas={areas.filter((a) => !a.archived || a.id === note.areaId).map(toAreaView)}>
        <LinksPanel self={{ type: "nota", id: note.id }} linked={linked} options={options} />
      </NoteEditor>
    </div>
  );
}
