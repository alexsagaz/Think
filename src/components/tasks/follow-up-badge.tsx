/** Etiqueta discreta da situação (decisão 83). "Não iniciada" e "Concluída" não aparecem: são o normal da aba. */
import { dependsLabel, FOLLOW_UP_LABEL, isReleased, pendingDeps, type FollowUpStatus, type TaskDep } from "@/lib/scheduler/follow-up";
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

/** Dependências (Fase 2): "Depende de: …" enquanto houver pendência; "Liberada" por 3 dias depois. */
export function DepsBadge({
  task,
  className,
}: {
  task: { status: string; dependsOn: TaskDep[]; releasedAt: string | null };
  className?: string;
}) {
  if (task.status === "concluida" || task.status === "cancelada") return null;
  const pending = pendingDeps(task.dependsOn);
  if (pending.length > 0) {
    return (
      <span
        title={`Depende de: ${pending.map((d) => d.title).join(", ")}`}
        className={cn("max-w-full truncate rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground", className)}
      >
        {dependsLabel(pending)}
      </span>
    );
  }
  if (isReleased(task, new Date().toISOString())) {
    return <span className={cn("rounded bg-broto/40 px-1.5 py-0.5 text-xs font-medium text-ink", className)}>Liberada</span>;
  }
  return null;
}
