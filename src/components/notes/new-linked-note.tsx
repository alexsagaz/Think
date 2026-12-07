"use client";

import { NotebookPen } from "lucide-react";
import { useState } from "react";
import type { AreaView } from "@/components/calendar/types";
import { Button } from "@/components/ui/button";
import type { LinkType } from "@/lib/db/notes";
import { NoteFormDialog } from "./note-form-dialog";

/** Cria uma nota já ligada ao registro e abre o editor. */
export function NewLinkedNote({
  linkTo,
  areas,
}: {
  linkTo: { type: LinkType; id: string };
  areas: AreaView[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <NotebookPen /> Nova nota
      </Button>
      <NoteFormDialog
        open={open}
        onOpenChange={setOpen}
        areas={areas}
        linkTo={linkTo}
        openAfter
      />
    </>
  );
}
