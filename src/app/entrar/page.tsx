import type { Metadata } from "next";
import { connection } from "next/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { ConfigNeeded } from "@/components/app/config-needed";
import { AuthForm } from "./auth-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function EntrarPage({ searchParams }: { searchParams: Promise<{ proximo?: string; erro?: string }> }) {
  await connection();
  if (!getSupabaseEnv()) return <ConfigNeeded />;
  const sp = await searchParams;
  const next = sp.proximo?.startsWith("/") && !sp.proximo.startsWith("//") ? sp.proximo : "/visao-geral";

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Rotina</CardTitle>
          <CardDescription>Entre para ver e ajustar a sua semana.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {sp.erro && (
            <p role="alert" className="text-sm text-destructive">
              {sp.erro === "confirmacao"
                ? "Não foi possível confirmar o e-mail. O link pode ter expirado."
                : "Não foi possível entrar."}
            </p>
          )}
          <AuthForm next={next} />
        </CardContent>
      </Card>
    </main>
  );
}
