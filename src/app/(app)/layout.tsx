import { LogOut } from "lucide-react";
import { redirect } from "next/navigation";
import { AppNav, BottomNav } from "@/components/app/app-nav";
import { CaptureBar } from "@/components/capture/capture-bar";
import { toAreaView } from "@/lib/calendar/views";
import { countInbox } from "@/lib/db/capture";
import { loadAreas } from "@/lib/db/routine";
import { listProjects } from "@/lib/db/tasks";
import { ConfigNeeded } from "@/components/app/config-needed";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getAppContext } from "@/lib/app-context";
import { signOutAction } from "../entrar/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAppContext();
  if (ctx.status === "unconfigured") return <ConfigNeeded />;
  if (ctx.status === "anonymous") redirect("/entrar");
  const [projects, areas, inboxCount] = await Promise.all([
    listProjects(ctx.db).catch(() => []),
    loadAreas(ctx.db).catch(() => []),
    countInbox(ctx.db).catch(() => 0),
  ]);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b bg-background">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
          <span className="font-serif text-xl italic">Rotina</span>
          <AppNav inboxCount={inboxCount} />
          <form action={signOutAction} className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:inline">{ctx.user.email}</span>
            <Button type="submit" variant="ghost" size="sm" aria-label="Sair">
              <LogOut className="size-4" aria-hidden />
              <span className="hidden sm:inline">Sair</span>
            </Button>
          </form>
        </div>
        <CaptureBar areas={areas.filter((a) => !a.archived).map(toAreaView)} projects={projects} />
      </header>
      <main className="mx-auto max-w-7xl px-4 pt-5 pb-24 md:pb-8">
        {ctx.setupError && (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>Não foi possível preparar seus dados</AlertTitle>
            <AlertDescription>{ctx.setupError}</AlertDescription>
          </Alert>
        )}
        {children}
      </main>
      <BottomNav inboxCount={inboxCount} />
    </div>
  );
}
