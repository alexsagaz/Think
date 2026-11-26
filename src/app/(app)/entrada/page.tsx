import type { Metadata } from "next";
import { Triage } from "@/components/inbox/triage";
import { getAppContext } from "@/lib/app-context";
import { toAreaView } from "@/lib/calendar/views";
import { listInbox } from "@/lib/db/capture";
import { loadAreas } from "@/lib/db/routine";
import { listProjects } from "@/lib/db/tasks";

export const metadata: Metadata = { title: "Caixa de entrada" };

export default async function EntradaPage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  const [items, areas, projects] = await Promise.all([listInbox(ctx.db), loadAreas(ctx.db), listProjects(ctx.db)]);
  return (
    <div className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h1 className="text-3xl">Caixa de entrada</h1>
        <p className="text-sm text-muted-foreground">Um item por vez. Responda “o que é isto?” e o app guarda no lugar certo.</p>
      </div>
      <Triage items={items} areas={areas.filter((a) => !a.archived).map(toAreaView)} projects={projects} />
    </div>
  );
}
