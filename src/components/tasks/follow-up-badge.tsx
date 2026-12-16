/** Etiqueta discreta da situação (decisão 83). "Não iniciada" e "Concluída" não aparecem: são o normal da aba. */
import { FOLLOW_UP_LABEL, type FollowUpStatus } from "@/lib/scheduler/follow-up";
import { formatShortDate } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function FollowUpBadge({
  status,
  waitingFor,
  followUpOn,
  blockedReason,
  className,
}: {
  status: FollowUpStatus;
  waitingFor?: string | null;
  followUpOn?: string | null;
  blockedReason?: string | null;
  className?: string;
}) {
  if (status === "nao_iniciada" || status === "concluida") return null;
  const text =
    status === "aguardando" && waitingFor
      ? `aguardando ${waitingFor}${followUpOn ? ` · cobrar ${formatShortDate(followUpOn)}` : ""}`
      : FOLLOW_UP_LABEL[status].toLowerCase();
  return (
    <span
      title={status === "bloqueada" && blockedReason ? `Bloqueada: ${blockedReason}` : undefined}
      className={cn(
        "max-w-full truncate rounded px-1.5 py-0.5 text-xs",
        status === "em_andamento" && "bg-broto/30 text-ink",
        status === "aguardando" && "border border-dashed border-muted-foreground/40 text-muted-foreground",
        status === "bloqueada" && "bg-muted text-muted-foreground",
        className,
      )}
    >
      {text}
    </span>
  );
}
