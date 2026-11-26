import { LogOut } from "lucide-react";
import { redirect } from "next/navigation";
import { AppNav, BottomNav } from "@/components/app/app-nav";
import { QuickCapture } from "@/components/tasks/quick-capture";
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
  const projects = await listProjects(ctx.db).catch(() => []);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
          <span className="font-semibold tracking-tight">Rotina</span>
          <AppNav />
          <div className="ml-auto flex items-center gap-2">
            <QuickCapture projects={projects} />
          </div>
          <form action={signOutAction} className="flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:inline">{ctx.user.email}</span>
            <Button type="submit" variant="ghost" size="sm" aria-label="Sair">
              <LogOut className="size-4" aria-hidden />
              <span className="hidden sm:inline">Sair</span>
            </Button>
          </form>
        </div>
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
      <BottomNav />
    </div>
  );
}
