"use client";

import { Pencil, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { toggleBlockActiveAction } from "@/app/(app)/actions";
import type { ConflictView } from "@/app/(app)/action-types";
import { BlockDialog } from "@/components/calendar/block-dialog";
import { KIND_ICON, THEME_CLASSES } from "@/components/calendar/block-style";
import { ConflictList } from "@/components/calendar/conflict-list";
import type { BlockView, NewBlockDraft, ProfileView } from "@/components/calendar/types";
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

export function RoutineEditor({ profiles, blocks }: { profiles: ProfileView[]; blocks: BlockView[] }) {
  const [dialog, setDialog] = useState<{ block: BlockView | null; draft: NewBlockDraft | null } | null>(null);
  const [activation, setActivation] = useState<{ block: BlockView; conflicts: ConflictView[] } | null>(null);
  const [pending, startTransition] = useTransition();

  const toggle = (block: BlockView, active: boolean, force = false) => {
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
        <div className="flex flex-wrap items-center gap-2">
          <TabsList className="h-auto flex-wrap">
            {profiles.map((p) => (
              <TabsTrigger key={p.id} value={p.id}>
                {p.name}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {profiles.map((profile) => {
          const own = blocks.filter((b) => b.profileId === profile.id).sort((a, b) => a.start - b.start || a.end - b.end);
          return (
            <TabsContent key={profile.id} value={profile.id} className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>
                  Dias: {profile.weekdays.length ? formatWeekdayList(profile.weekdays) : "nenhum (atribua acima)"} ·{" "}
                  {own.length} blocos
                </span>
                <Button
                  size="sm"
                  className="ml-auto"
                  onClick={() => setDialog({ block: null, draft: { profileId: profile.id, weekdays: null, start: 600, end: 660 } })}
                >
                  <Plus /> Novo bloco
                </Button>
              </div>
              <ul className="divide-y rounded-lg border bg-card">
                {own.map((block) => {
                  const Icon = KIND_ICON[block.kind];
                  const dormant = block.appliesTo.length === 0;
                  return (
                    <li key={block.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm", !block.active && "opacity-55")}>
                      <span className="w-24 shrink-0 tabular-nums">
                        {formatHHMM(block.start)}–{formatHHMM(block.end)}
                      </span>
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        {block.theme && <span className={cn("size-2.5 shrink-0 rounded-full", THEME_CLASSES[block.theme].dot)} aria-hidden />}
                        <span className="truncate font-medium">{block.title}</span>
                      </span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Icon className="size-3.5" aria-hidden />
                        {KIND_LABEL[block.kind]}
                      </span>
                      <span className="w-full text-xs text-muted-foreground sm:w-auto">
                        {block.theme ? THEME_LABEL[block.theme] : "Sem tema"}
                        {block.energyLevel ? ` · energia ${ENERGY_LABEL[block.energyLevel].toLowerCase()}` : ""}
                        {block.weekdays ? ` · só ${formatWeekdayList(block.weekdays)}` : ""}
                        {block.isHabit ? " · hábito" : ""}
                        {dormant ? " · (nenhum dia ativo neste perfil)" : ""}
                      </span>
                      <label className="flex items-center gap-1.5 text-xs">
                        <Checkbox
                          checked={block.active}
                          disabled={pending}
                          onCheckedChange={(c) => toggle(block, c === true)}
                          aria-label={`Ativo: ${block.title}`}
                        />
                        Ativo
                      </label>
                      <Button variant="ghost" size="icon-sm" aria-label={`Editar ${block.title}`} onClick={() => setDialog({ block, draft: null })}>
                        <Pencil />
                      </Button>
                    </li>
                  );
                })}
                {own.length === 0 && <li className="px-3 py-4 text-sm text-muted-foreground">Nenhum bloco neste perfil.</li>}
              </ul>
            </TabsContent>
          );
        })}
      </Tabs>

      <BlockDialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        profiles={profiles}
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
