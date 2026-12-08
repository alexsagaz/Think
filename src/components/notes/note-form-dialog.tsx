"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { createNoteAction } from "@/app/(app)/notes-actions";
import { AreaSelect } from "@/components/areas/area-ui";
import type { AreaView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DictateButton } from "@/components/app/dictate-button";
import { appendDictation } from "@/lib/voice/dictation";
import type { LinkType, NoteKind } from "@/lib/db/notes";
import { looksLikeUrl, NoteKindPicker } from "./note-kind";

const HINT: Record<NoteKind, string> = {
  nota: "Texto livre em Markdown, para consultar depois.",
  ideia: "Algo para guardar e pensar depois. Pode virar tarefa ou projeto.",
  link: "Um endereço para ler, ver ou guardar como referência.",
  pensamento: "Um registro rápido do que passou pela cabeça.",
};

/**
 * Nova nota (decisão 75). Usada pela captura rápida, pela lista de notas e pelos
 * projetos (já ligada). Se o texto inicial for um endereço web, começa como link.
 */
export function NoteFormDialog({
  open,
  onOpenChange,
  areas,
  initialText = "",
  initialKind = "nota",
  linkTo = null,
  openAfter = false,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  areas: AreaView[];
  initialText?: string;
  initialKind?: NoteKind;
  linkTo?: { type: LinkType; id: string } | null;
  /** Abre o editor depois de criar (em vez de só avisar). */
  openAfter?: boolean;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<NoteKind>(initialKind);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [body, setBody] = useState("");
  const [areaId, setAreaId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    const t = initialText.trim();
    const isUrl = looksLikeUrl(t);
    setKind(isUrl ? "link" : initialKind);
    setUrl(isUrl ? t : "");
    // Texto longo: a primeira linha vira título e o resto vai para o corpo.
    const [head = "", ...rest] = isUrl ? [""] : t.split("\n");
    setTitle(head.slice(0, 200));
    setBody(
      [head.length > 200 ? head.slice(200) : "", ...rest].join("\n").trim(),
    );
    setAreaId(null);
  }, [open, initialText, initialKind]);

  const save = () =>
    start(async () => {
      const finalTitle =
        title.trim() ||
        (kind === "link"
          ? url
              .trim()
              .replace(/^https?:\/\//i, "")
              .slice(0, 200)
          : "");
      const r = await createNoteAction({
        title: finalTitle,
        body,
        kind,
        url: kind === "link" ? url : null,
        areaId,
        linkTo,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      onOpenChange(false);
      if (openAfter) router.push(`/notas/${r.id}`);
      else
        toast.success(r.message ?? "Nota guardada.", {
          action: {
            label: "Abrir",
            onClick: () => router.push(`/notas/${r.id}`),
          },
        });
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nova nota</DialogTitle>
          <DialogDescription>{HINT[kind]}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <NoteKindPicker value={kind} onChange={setKind} />
          {kind === "link" && (
            <div className="grid gap-1.5">
              <Label htmlFor="nota-url">Endereço</Label>
              <Input
                id="nota-url"
                type="url"
                inputMode="url"
                placeholder="https://"
                maxLength={2000}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="nota-titulo">
              Título{kind === "link" ? " (opcional)" : ""}
            </Label>
            <Input
              id="nota-titulo"
              autoFocus={kind !== "link"}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="nota-corpo">
                Texto (opcional, aceita Markdown)
              </Label>
              <DictateButton
                onText={(t) =>
                  setBody((cur) => appendDictation(cur, t, 100000))
                }
              />
            </div>
            <Textarea
              id="nota-corpo"
              rows={4}
              maxLength={100000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Área</Label>
            <AreaSelect areas={areas} value={areaId} onChange={setAreaId} />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={
                pending ||
                (kind === "link" ? !url.trim() && !title.trim() : !title.trim())
              }
            >
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
