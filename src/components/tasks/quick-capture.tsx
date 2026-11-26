"use client";

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Project } from "@/lib/db/schemas";
import { TaskFormDialog } from "./task-form-dialog";

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable));
}

/** Captura rápida em qualquer tela: botão "+" (topo e botão flutuante no celular) e tecla N. */
export function QuickCapture({ projects }: { projects: Project[] }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <Button size="sm" className="hidden sm:inline-flex" onClick={() => setOpen(true)} title="Captura rápida (tecla N)">
        <Plus /> Capturar
      </Button>
      <Button
        size="icon-lg"
        className="fixed right-4 bottom-20 z-40 rounded-full shadow-lg sm:hidden"
        onClick={() => setOpen(true)}
        aria-label="Captura rápida"
      >
        <Plus />
      </Button>
      <TaskFormDialog open={open} onOpenChange={setOpen} task={null} projects={projects} compact />
    </>
  );
}
