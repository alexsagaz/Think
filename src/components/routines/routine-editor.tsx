"use client";

import { Pencil, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { toggleBlockActiveAction } from "@/app/(app)/actions";
import type { ConflictView } from "@/app/(app)/action-types";
import { BlockDialog } from "@/components/calendar/block-dialog";
import { AreaDot } from "@/components/areas/area-ui";
import { KIND_ICON } from "@/components/calendar/block-style";
import { ConflictList } from "@/components/calendar/conflict-list";
import type { AreaView, BlockView, NewBlockDraft, ProfileView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ENERGY_LABEL, formatWeekdayList, KIND_LABEL, THEME_LABEL } from "@/lib/labels";
import { formatHHMM } from "@/lib/scheduler/time";
import { cn } from "@/lib/utils";
import { useOptimisticList } from "@/lib/client/use-optimistic-list";

export function RoutineEditor({ profiles, blocks: serverBlocks, areas }: { profiles: ProfileView[]; blocks: BlockView[]; areas: AreaView[] }) {
  const [dialog, setDialog] = useState<{ block: BlockView | null; draft: NewBlockDraft | null } | null>(null);
  const [activation, setActivation] = useState<{ block: BlockView; conflicts: ConflictView[] } | null>(null);
  const [pending, startTransition] = useTransition();
  // Ativar/desativar responde na hora (decisão 53). Se houver conflito, a tela volta e pergunta.
  const { items: blocks, isPending, mutate } = useOptimisticList(serverBlocks);

  const toggle = (block: BlockView, active: boolean, force = false) => {
    if (!force) {
      mutate({ id: block.id, change: { active } }, async () => {
        const result = await toggleBlockActiveAction({ blockId: block.id, active }, false);
        if (!result.ok && result.conflicts) {
          setActivation({ block, conflicts: result.conflicts });
          return { ok: true };
        }
        return result.ok ? result : { ok: false, error: result.error };
      });
      return;
    }
    startTransition(async () => {
      const result = await toggleBlockActiveAction({ blockId: block.id, active }, force);
      if (result.ok) {
        toast.success(result.message ?? "Atualizado.");
        setActivation(null);
      } else if (result.conflicts) setActivation({ block, conflicts: result.conflicts });
      else toast.error(result.error);
    });
  };

  return (
    <>
      <Tabs defaultValue={profiles[0]?.id}>
        <TabsList className="h-auto flex-wrap justify-start gap-1 bg-transparent p-0">
          {profiles.map((p) => (
            <TabsTrigger
              key={p.id}
              value={p.id}
              className="rounded-none border-0 border-b-2 border-transparent bg-transparent px-2 pb-1 font-serif text-base shadow-none data-[state=active]:border-ink data-[state=active]:bg-transparent data-[state=active]:shadow-none"
            >
              {p.name}
            </TabsTrigger>
          ))}
        </TabsList>
        {profiles.map((profile) => {
          const own = blocks.filter((b) => b.profileId === profile.id).sort((a, b) => a.start - b.start || a.end - b.end);
          const periods = [
            { label: "Manhã", from: 0, to: 720 },
            { label: "Tarde", from: 720, to: 1080 },
            { label: "Noite", from: 1080, to: 1441 },
          ];
          return (
            <TabsContent key={profile.id} value={profile.id} className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4">
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span className="italic">
                  {profile.weekdays.length ? formatWeekdayList(profile.weekdays) : "nenhum dia (atribua acima)"} · {own.length} blocos
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  onClick={() => setDialog({ block: null, draft: { profileId: profile.id, weekdays: null, start: 600, end: 660 } })}
                >
                  <Plus /> Novo bloco
                </Button>
              </div>
              {periods.map((period) => {
                const list = own.filter((b) => b.start >= period.from && b.start < period.to);
                if (list.length === 0) return null;
                return (
                  <section key={period.label} className="grid grid-cols-[minmax(0,1fr)] gap-1" aria-label={period.label}>
                    <h3 className="text-lg text-muted-foreground">{period.label}</h3>
                    <ul className="grid grid-cols-[minmax(0,1fr)] rounded-lg border bg-card px-3 sm:px-4">
                      {list.map((block) => {
                        const Icon = KIND_ICON[block.kind];
                        const dormant = block.appliesTo.length === 0;
                        return (
                          <li
                            key={block.id}
                            className={cn(
                              "grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-start gap-x-3 py-2.5 text-sm rule-dotted last:border-b-0",
                              !block.active && "opacity-50",
                            )}
                          >
                            <span className="pt-0.5 font-serif tabular-nums text-muted-foreground">
                              {formatHHMM(block.start)}
                              <span className="block text-[0.7rem] leading-tight">{formatHHMM(block.end)}</span>
                            </span>
                            <button type="button" className="min-w-0 text-left" onClick={() => setDialog({ block, draft: null })} aria-label={`Editar ${block.title}`}>
                              <span className="flex items-center gap-1.5">
                                {block.area ? (
                                  <AreaDot area={block.area} />
                                ) : (
                                  <Icon className="size-3.5 shrink-0 opacity-50" aria-hidden />
                                )}
                                <span className="truncate font-medium">{block.title}</span>
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {[
                                  KIND_LABEL[block.kind],
                                  block.area?.name ?? null,
                                  block.energyLevel ? `energia ${ENERGY_LABEL[block.energyLevel].toLowerCase()}` : null,
                                  block.weekdays ? `só ${formatWeekdayList(block.weekdays)}` : null,
                                  block.isHabit ? "hábito" : null,
                                  dormant ? "sem dia ativo neste perfil" : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </button>
                            <span className="flex items-center gap-1">
                              <Checkbox
                                checked={block.active}
                                disabled={isPending(block.id)}
                                onCheckedChange={(c) => toggle(block, c === true)}
                                aria-label={`Ativo: ${block.title}`}
                                title={block.active ? "Ativo" : "Desativado"}
                              />
                              <Button variant="ghost" size="icon-sm" aria-label={`Editar ${block.title}`} onClick={() => setDialog({ block, draft: null })}>
                                <Pencil />
                              </Button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
              {own.length === 0 && <p className="text-sm text-muted-foreground">Nenhum bloco neste perfil.</p>}
            </TabsContent>
          );
        })}
      </Tabs>

      <BlockDialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        profiles={profiles}
        areas={areas}
        block={dialog?.block ?? null}
        draft={dialog?.draft ?? null}
      />

      <Dialog open={activation !== null} onOpenChange={(o) => !o && setActivation(null)}>
        {activation && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Ativar “{activation.block.title}”?</DialogTitle>
              <DialogDescription>Ativar este bloco cria sobreposição de horários.</DialogDescription>
            </DialogHeader>
            <ConflictList conflicts={activation.conflicts} />
            <DialogFooter>
              <Button variant="outline" onClick={() => setActivation(null)}>
                Cancelar
              </Button>
              <Button disabled={pending} onClick={() => toggle(activation.block, true, true)}>
                Ativar mesmo assim
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
