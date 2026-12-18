"use client";

import {
  FolderPlus,
  Inbox,
  Lightbulb,
  ListTodo,
  NotebookPen,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { addInboxAction } from "@/app/(app)/capture-actions";
import { OPEN_CAPTURE_EVENT } from "@/components/app/app-nav";
import type { AreaView } from "@/components/calendar/types";
import { TaskFormDialog } from "@/components/tasks/task-form-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { DictateButton } from "@/components/app/dictate-button";
import { appendDictation } from "@/lib/voice/dictation";
import type { Project } from "@/lib/db/schemas";
import { NoteFormDialog } from "@/components/notes/note-form-dialog";
import { cn } from "@/lib/utils";
import { AiCaptureDialog } from "./ai-capture-dialog";
import { ProjectFormDialog } from "./project-form-dialog";

type Mode = null | "tarefa" | "projeto" | "ideia" | "nota" | "ia";

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(
    el &&
    (el.tagName === "INPUT" ||
      el.tagName === "TEXTAREA" ||
      el.tagName === "SELECT" ||
      el.isContentEditable),
  );
}

/**
 * Captura em cinco modos: entrada livre (vai para a Caixa de entrada, sem decidir nada)
 * ou direto como tarefa, projeto, ideia ou nota (decisão 75; um endereço web vira link).
 */
export function CaptureBar({
  areas,
  projects,
}: {
  areas: AreaView[];
  projects: Project[];
}) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>(null);
  const [sheet, setSheet] = useState(false);
  const [, start] = useTransition();
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() !== "n" ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        isTyping(e.target)
      )
        return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      if (window.matchMedia("(min-width: 768px)").matches)
        inputRef.current?.focus();
      else setSheet(true);
    };
    const onOpen = () => setSheet(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_CAPTURE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_CAPTURE_EVENT, onOpen);
    };
  }, []);

  const free = () => {
    const t = text.trim();
    if (!t) {
      inputRef.current?.focus();
      return;
    }
    // Limpa na hora (o que for digitado em seguida não é apagado); devolve o texto se falhar.
    setText("");
    setSheet(false);
    // Confirma na hora (decisão 53); se o servidor falhar, avisa e devolve o texto.
    toast.success("Guardado na Caixa de entrada.");
    start(async () => {
      const r = await addInboxAction({ text: t });
      if (!r.ok) {
        setText((cur) => (cur ? cur : t));
        toast.error(r.error ?? "Não foi possível guardar.");
      }
    });
  };

  const open = (m: Exclude<Mode, null>) => {
    setSheet(false);
    setMode(m);
  };

  const done = (o: boolean) => {
    if (!o) {
      setMode(null);
      setText("");
    }
  };

  const buttons = (
    <div className="flex flex-wrap gap-1">
      <Button
        type="button"
        size="sm"
        onClick={free}
        title="Guardar na Caixa de entrada (Enter)"
        className="bg-framboesa text-white hover:bg-framboesa/90"
      >
        <Inbox /> Entrada livre
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => open("tarefa")}
      >
        <ListTodo /> Tarefa
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => open("projeto")}
      >
        <FolderPlus /> Projeto
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => open("ideia")}
      >
        <Lightbulb /> Ideia
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => open("nota")}
      >
        <NotebookPen /> Nota
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => open("ia")}
        title="A IA separa o texto em tarefas, compromissos, lembretes e compras, e pergunta o que faltar"
      >
        <Sparkles /> Organizar com IA
      </Button>
    </div>
  );

  const field = (className: string) => (
    <div className="relative min-w-0 flex-1">
      <Textarea
        ref={inputRef}
        rows={1}
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            free();
          }
        }}
        placeholder="Escreva qualquer coisa… (tecla N)"
        aria-label="Captura: escreva qualquer coisa"
        className={cn(className, "pr-11")}
      />
      <DictateButton
        className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full"
        onText={(t) => setText((cur) => appendDictation(cur, t, 1000))}
      />
    </div>
  );

  return (
    <>
      <div className="hidden items-center gap-2 py-1.5 md:flex">
        {field(
          "min-h-10 w-full resize-none rounded-full border-2 bg-card px-5 py-2 text-base",
        )}
        {buttons}
      </div>

      <Dialog open={sheet} onOpenChange={setSheet}>
        <DialogContent className="top-[30%] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Capturar</DialogTitle>
            <DialogDescription>
              Escreva e escolha: entrada livre (decide depois) ou já como
              tarefa, projeto, ideia ou nota.
            </DialogDescription>
          </DialogHeader>
          {field("min-h-20 w-full rounded-2xl bg-card text-base")}
          {buttons}
        </DialogContent>
      </Dialog>

      <TaskFormDialog
        open={mode === "tarefa"}
        onOpenChange={done}
        task={null}
        projects={projects}
        areas={areas}
        initialTitle={text}
      />
      <ProjectFormDialog
        open={mode === "projeto"}
        onOpenChange={done}
        areas={areas}
        initialName={text}
      />
      <AiCaptureDialog
        open={mode === "ia"}
        onOpenChange={done}
        initialText={text}
        areas={areas}
        projects={projects}
      />
      <NoteFormDialog
        open={mode === "ideia" || mode === "nota"}
        onOpenChange={done}
        areas={areas}
        initialText={text}
        initialKind={mode === "ideia" ? "ideia" : "nota"}
      />
    </>
  );
}
