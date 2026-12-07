"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { colorHex } from "@/lib/colors";
import { useState } from "react";
import { AreaTag } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import { ProjectFormDialog } from "@/components/capture/project-form-dialog";
import { Button } from "@/components/ui/button";

export interface ProjectCard {
  id: string;
  name: string;
  status: "ideia" | "ativo" | "pausado" | "concluido";
  goal: string | null;
  area: AreaView | null;
  /** Cor do projeto ou, sem ela, a da área (decisão 79). */
  color: string | null;
  total: number;
  done: number;
}

const STATUS_LABEL = { ideia: "Ideia", ativo: "Ativos", pausado: "Pausados", concluido: "Concluídos" } as const;

export function ProjectList({ projects, areas }: { projects: ProjectCard[]; areas: AreaView[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Plus /> Novo projeto
        </Button>
      </div>
      {projects.length === 0 && <p className="rounded-lg border bg-card px-3 py-6 text-center text-sm text-muted-foreground">Nenhum projeto ainda.</p>}
      {(["ativo", "ideia", "pausado", "concluido"] as const).map((st) => {
        const list = projects.filter((p) => p.status === st);
        if (list.length === 0) return null;
        return (
          <section key={st} className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-label={STATUS_LABEL[st]}>
            <h2 className="text-lg text-muted-foreground">{STATUS_LABEL[st]}</h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {list.map((p) => {
                const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
                return (
                  <li key={p.id}>
                    <Link
                      href={`/projetos/${p.id}`}
                      className="block rounded-lg border border-l-4 bg-card p-3 transition-colors hover:bg-secondary/50"
                      style={p.color ? { borderLeftColor: colorHex(p.color) } : undefined}
                    >
                      <span className="block truncate font-serif text-lg">{p.name}</span>
                      {p.goal && <span className="block truncate text-sm text-muted-foreground">{p.goal}</span>}
                      <span className="mt-2 flex items-center gap-3">
                        <AreaTag area={p.area} />
                        <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                          {p.done}/{p.total} passos
                        </span>
                      </span>
                      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-secondary" aria-hidden>
                        <span className="block h-full bg-ink/60" style={{ width: `${pct}%` }} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <ProjectFormDialog open={open} onOpenChange={setOpen} areas={areas} />
    </div>
  );
}
