import { ColorDot } from "@/components/areas/color-picker";
import { formatMinutes } from "@/lib/labels";
import { averageScore } from "@/lib/scheduler/life-wheel";
import { cn } from "@/lib/utils";

export interface HistoryColumn {
  key: string;
  label: string;
}

export interface HistoryRow {
  id: string;
  name: string;
  color: string;
  /** Por coluna: nota (ou null) e minutos registrados. */
  cells: Record<string, { score: number | null; minutes: number }>;
}

/** Comparação por período (decisão 81): nota grande, tempo pequeno embaixo. */
export function HistoryTable({ columns, rows, caption }: { columns: HistoryColumn[]; rows: HistoryRow[]; caption: string }) {
  const avg = (key: string) => averageScore(rows.map((r) => r.cells[key]?.score ?? null));
  return (
    <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-rule">
      <table className="w-full min-w-max text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className="sticky left-0 bg-card px-3 py-2 text-left font-semibold">
              Área
            </th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className="px-2 py-2 text-center font-semibold">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-rule">
              <th scope="row" className="sticky left-0 bg-card px-3 py-1.5 text-left font-semibold">
                <span className="flex items-center gap-1.5">
                  <ColorDot color={r.color} />
                  <span className="max-w-32 truncate">{r.name}</span>
                </span>
              </th>
              {columns.map((c, i) => {
                const cell = r.cells[c.key];
                const prev = i > 0 ? r.cells[columns[i - 1]!.key]?.score : null;
                const s = cell?.score ?? null;
                return (
                  <td key={c.key} className="px-2 py-1.5 text-center">
                    <span
                      className={cn(
                        "block text-base font-extrabold tabular-nums",
                        s == null && "text-muted-foreground/50",
                        s != null && prev != null && s > prev && "text-oliva",
                        s != null && prev != null && s < prev && "text-laranja",
                      )}
                    >
                      {s ?? "–"}
                    </span>
                    <span className="block text-[11px] tabular-nums text-muted-foreground">{cell && cell.minutes > 0 ? formatMinutes(cell.minutes) : " "}</span>
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="border-t border-rule bg-soft/60">
            <th scope="row" className="sticky left-0 bg-soft px-3 py-1.5 text-left text-xs font-bold">
              Média
            </th>
            {columns.map((c) => (
              <td key={c.key} className="px-2 py-1.5 text-center text-sm font-bold tabular-nums">
                {avg(c.key) ?? "–"}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
