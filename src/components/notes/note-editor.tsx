"use client";

import {
  Archive,
  ArchiveRestore,
  Download,
  ExternalLink,
  FolderPlus,
  ListTodo,
  Pin,
  PinOff,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import {
  convertNoteAction,
  deleteNoteAction,
  saveNoteAction,
  setNoteFlagsAction,
} from "@/app/(app)/notes-actions";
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
import type { Note, NoteKind } from "@/lib/db/notes";
import { noteSlug, noteToMarkdown } from "@/lib/notes/export";
import { cn } from "@/lib/utils";
import { Markdown } from "./markdown";
import { NoteKindPicker } from "./note-kind";

type Draft = {
  title: string;
  body: string;
  kind: NoteKind;
  url: string;
  areaId: string | null;
};
type SaveState = "salvo" | "pendente" | "salvando" | "erro" | "sem-titulo";

const SAVE_LABEL: Record<SaveState, string> = {
  salvo: "Salvo",
  pendente: "Alterado…",
  salvando: "Salvando…",
  erro: "Não salvou. Tente de novo.",
  "sem-titulo": "Dê um título para salvar.",
};

/** Editor da nota: Markdown com prévia, salvamento automático, ligações e ações (decisão 75). */
export function NoteEditor({
  note,
  areas,
  children,
}: {
  note: Note;
  areas: AreaView[];
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>({
    title: note.title,
    body: note.body,
    kind: note.kind,
    url: note.url ?? "",
    areaId: note.areaId,
  });
  const [view, setView] = useState<"escrever" | "ver">(
    note.body.trim() ? "ver" : "escrever",
  );
  const [state, setState] = useState<SaveState>("salvo");
  const [flags, setFlags] = useState({
    archived: note.archived,
    pinned: note.pinned,
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, startBusy] = useTransition();

  // Salvamento automático: um salvamento por vez; o que mudar enquanto salva entra no próximo.
  const latest = useRef(draft);
  const dirty = useRef(false);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current || saving.current) return;
    const d = latest.current;
    if (!d.title.trim()) {
      setState("sem-titulo");
      return;
    }
    dirty.current = false;
    saving.current = true;
    setState("salvando");
    const r = await saveNoteAction({
      id: note.id,
      title: d.title,
      body: d.body,
      kind: d.kind,
      url: d.kind === "link" ? d.url : null,
      areaId: d.areaId,
    });
    saving.current = false;
    if (!r.ok) {
      dirty.current = true;
      setState("erro");
      toast.error(r.error ?? "Não foi possível salvar a nota.");
      return;
    }
    if (dirty.current) void flush();
    else setState("salvo");
  }, [note.id]);

  const change = (patch: Partial<Draft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch };
      latest.current = next;
      return next;
    });
    dirty.current = true;
    setState("pendente");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  };

  // Ao sair da tela (ou fechar a aba), salva o que ficou pendente.
  useEffect(() => {
    const onLeave = () => {
      if (dirty.current) void flush();
    };
    window.addEventListener("beforeunload", onLeave);
    document.addEventListener("visibilitychange", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      document.removeEventListener("visibilitychange", onLeave);
      onLeave();
    };
  }, [flush]);

  const setFlag = (patch: { archived?: boolean; pinned?: boolean }) => {
    const before = flags;
    setFlags({ ...flags, ...patch });
    startTransition(async () => {
      const r = await setNoteFlagsAction({ id: note.id, ...patch });
      if (r.ok) toast.success(r.message ?? "Feito.");
      else {
        setFlags(before);
        toast.error(r.error ?? "Não foi possível salvar.");
      }
    });
  };

  const convert = (to: "tarefa" | "projeto") =>
    startBusy(async () => {
      await flush();
      const r = await convertNoteAction({ id: note.id, to });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const href =
        to === "tarefa" ? `/execucao?tarefa=${r.id}` : `/projetos/${r.id}`;
      toast.success(r.message ?? "Feito.", {
        action: {
          label: to === "tarefa" ? "Ver" : "Abrir projeto",
          onClick: () => router.push(href),
        },
      });
    });

  const remove = () =>
    startBusy(async () => {
      dirty.current = false;
      const r = await deleteNoteAction({ id: note.id });
      if (!r.ok) {
        toast.error(r.error ?? "Não foi possível excluir.");
        return;
      }
      toast.success(r.message ?? "Nota excluída.");
      router.push("/notas");
    });

  const exportMd = () => {
    const blob = new Blob(
      [
        noteToMarkdown({
          title: draft.title,
          url: draft.kind === "link" ? draft.url || null : null,
          body: draft.body,
        }),
      ],
      {
        type: "text/markdown;charset=utf-8",
      },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${noteSlug(draft.title)}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <article className="grid grid-cols-[minmax(0,1fr)] content-start gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <NoteKindPicker
            value={draft.kind}
            onChange={(kind) => change({ kind })}
          />
          <span
            role="status"
            className={cn(
              "ml-auto text-xs",
              state === "erro" || state === "sem-titulo"
                ? "font-semibold text-framboesa"
                : "text-muted-foreground",
            )}
          >
            {SAVE_LABEL[state]}
          </span>
        </div>
        <label htmlFor="nota-titulo" className="sr-only">
          Título
        </label>
        <Textarea
          id="nota-titulo"
          rows={1}
          maxLength={200}
          value={draft.title}
          onChange={(e) =>
            change({ title: e.target.value.replace(/\n/g, " ") })
          }
          placeholder="Título"
          className="min-h-0 resize-none border-0 bg-transparent px-0 text-3xl leading-tight font-extrabold shadow-none focus-visible:ring-0 md:text-3xl"
        />
        {draft.kind === "link" && (
          <div className="flex items-center gap-2">
            <Label htmlFor="nota-url" className="sr-only">
              Endereço
            </Label>
            <Input
              id="nota-url"
              type="url"
              inputMode="url"
              placeholder="https://"
              maxLength={2000}
              value={draft.url}
              onChange={(e) => change({ url: e.target.value })}
            />
            {/^https?:\/\//i.test(draft.url) && (
              <Button
                asChild
                variant="outline"
                size="icon"
                aria-label="Abrir endereço em outra aba"
              >
                <a href={draft.url} target="_blank" rel="noreferrer noopener">
                  <ExternalLink />
                </a>
              </Button>
            )}
          </div>
        )}

        <div
          className="flex items-center gap-1"
          role="tablist"
          aria-label="Modo"
        >
          {(["escrever", "ver"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn(
                "rounded-full px-3 py-1 text-sm font-semibold",
                view === v ? "bg-oliva-profundo text-creme" : "hover:bg-soft",
              )}
            >
              {v === "escrever" ? "Escrever" : "Ver"}
            </button>
          ))}
          <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
            # título · **negrito** · - lista · - [ ] tarefa
          </span>
          {view === "escrever" && (
            <DictateButton
              className="ml-auto sm:ml-0"
              onText={(t) =>
                change({
                  body: appendDictation(latest.current.body, t, 100000),
                })
              }
            />
          )}
        </div>
        {view === "escrever" ? (
          <Textarea
            aria-label="Texto da nota (Markdown)"
            value={draft.body}
            maxLength={100000}
            onChange={(e) => change({ body: e.target.value })}
            placeholder="Escreva aqui. Aceita Markdown."
            className="min-h-[50vh] rounded-3xl bg-card p-4 font-mono text-sm leading-relaxed sm:p-5"
          />
        ) : (
          <div
            className="min-h-[30vh] rounded-3xl bg-card p-4 ring-1 ring-rule sm:p-6"
            onDoubleClick={() => setView("escrever")}
          >
            {draft.body.trim() ? (
              <Markdown text={draft.body} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Sem texto ainda. Toque em “Escrever”.
              </p>
            )}
          </div>
        )}
      </article>

      <aside className="grid grid-cols-[minmax(0,1fr)] content-start gap-5">
        <div className="grid gap-1.5">
          <Label>Área</Label>
          <AreaSelect
            areas={areas}
            value={draft.areaId}
            onChange={(areaId) => change({ areaId })}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFlag({ pinned: !flags.pinned })}
          >
            {flags.pinned ? <PinOff /> : <Pin />}{" "}
            {flags.pinned ? "Desafixar" : "Fixar"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFlag({ archived: !flags.archived })}
          >
            {flags.archived ? <ArchiveRestore /> : <Archive />}{" "}
            {flags.archived ? "Desarquivar" : "Arquivar"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => convert("tarefa")}
          >
            <ListTodo /> Virar tarefa
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => convert("projeto")}
          >
            <FolderPlus /> Virar projeto
          </Button>
          <Button variant="outline" size="sm" onClick={exportMd}>
            <Download /> Exportar .md
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-framboesa"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 /> Excluir
          </Button>
        </div>

        {children}
      </aside>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Excluir “{draft.title || "nota"}”?</DialogTitle>
            <DialogDescription>
              A nota e as ligações dela somem. Se quiser só tirar da frente, use
              Arquivar.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={busy} onClick={remove}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
