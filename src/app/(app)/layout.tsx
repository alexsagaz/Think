import { Suspense } from "react";
import { redirect } from "next/navigation";
import { BottomNav, Logo, SideNav } from "@/components/app/app-nav";
import { SearchButton, SearchDialog } from "@/components/app/search-dialog";
import { CaptureBar } from "@/components/capture/capture-bar";
import { toAreaView } from "@/lib/calendar/views";
import { countInbox } from "@/lib/db/capture";
import { loadAreas } from "@/lib/db/routine";
import { listProjects } from "@/lib/db/tasks";
import { ConfigNeeded } from "@/components/app/config-needed";
import { getAppContext } from "@/lib/app-context";
import { timed } from "@/lib/perf/timing";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAppContext();
  if (ctx.status === "unconfigured") return <ConfigNeeded />;
  if (ctx.status === "anonymous") redirect("/entrar");
  const [projects, areas, inboxCount] = await timed("layout", () =>
    Promise.all([listProjects(ctx.db).catch(() => []), loadAreas(ctx.db).catch(() => []), countInbox(ctx.db).catch(() => 0)]),
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1600px] gap-5 p-3">
      <Suspense fallback={<div className="hidden w-64 shrink-0 lg:block" />}>
        <SideNav inboxCount={inboxCount} email={ctx.user.email} />
      </Suspense>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 -mx-3 bg-background/95 px-3 pt-1 backdrop-blur lg:mx-0 lg:px-0">
          <div className="flex items-center gap-2 py-1 lg:hidden">
            <Logo className="size-7" />
            <span className="text-lg font-extrabold tracking-tight">meu OS</span>
            <SearchButton compact className="ml-auto" />
          </div>
          <div className="flex items-center gap-2">
            <SearchButton className="hidden w-52 shrink-0 lg:flex" />
            <div className="min-w-0 flex-1">
              <CaptureBar areas={areas.filter((a) => !a.archived).map(toAreaView)} projects={projects} />
            </div>
          </div>
          <SearchDialog />
        </header>
        <main className="pt-4 pb-28 lg:pb-8">{children}</main>
      </div>
      <Suspense fallback={null}>
        <BottomNav inboxCount={inboxCount} />
      </Suspense>
    </div>
  );
}
