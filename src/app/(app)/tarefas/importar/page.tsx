import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ImportForm } from "@/components/tasks/import-form";
import { getAppContext } from "@/lib/app-context";

export const metadata: Metadata = { title: "Importar projetos e tarefas" };

export default async function ImportarPage() {
  const ctx = await getAppContext();
  if (ctx.status !== "ok") return null;
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <Link href="/tarefas" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Tarefas
        </Link>
        <h1 className="text-3xl">Importar projetos e tarefas</h1>
        <p className="text-sm text-muted-foreground">
          Cole o JSON ou escolha um arquivo. Antes de gravar, você vê o que vai ser criado ou atualizado. Nada é apagado e nada entra no plano do dia.
        </p>
      </div>
      <ImportForm />
    </div>
  );
}
