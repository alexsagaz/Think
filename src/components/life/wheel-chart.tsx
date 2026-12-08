import { colorHex } from "@/lib/colors";
import { axisPoint, scorePolygon, SCORE_MAX } from "@/lib/scheduler/life-wheel";

export interface WheelAxis {
  id: string;
  name: string;
  color: string;
}

const W = 440;
const H = 330;
const CX = W / 2;
const CY = H / 2;
const R = 100;

/**
 * Roda da vida em SVG (decisão 81): um eixo por área, nota de 1 a 10.
 * `current` preenchida; `previous` tracejada, para comparar.
 */
export function WheelChart({
  axes,
  current,
  previous,
  currentLabel,
  previousLabel,
}: {
  axes: WheelAxis[];
  current: (number | null)[];
  previous?: (number | null)[] | null;
  currentLabel: string;
  previousLabel?: string;
}) {
  if (axes.length < 3) return <p className="text-sm text-muted-foreground">A roda precisa de pelo menos 3 áreas.</p>;
  const n = axes.length;
  const ring = (v: number) => axes.map((_, i) => axisPoint(i, n, (R * v) / SCORE_MAX, CX, CY)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const hasPrev = !!previous?.some((s) => s != null);
  const summary = axes.map((a, i) => `${a.name}: ${current[i] ?? "sem nota"}${hasPrev ? ` (antes ${previous?.[i] ?? "sem nota"})` : ""}`).join("; ");

  return (
    <figure className="grid gap-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-md justify-self-center" role="img" aria-label={`Roda da vida, ${currentLabel}. ${summary}`}>
        {[2, 4, 6, 8, 10].map((v) => (
          <polygon key={v} points={ring(v)} fill="none" stroke="currentColor" strokeOpacity={v === 10 ? 0.25 : 0.1} />
        ))}
        {axes.map((a, i) => {
          const end = axisPoint(i, n, R, CX, CY);
          const lab = axisPoint(i, n, R + 16, CX, CY);
          const anchor = Math.abs(lab.x - CX) < 4 ? "middle" : lab.x > CX ? "start" : "end";
          const dy = lab.y < CY - R * 0.6 ? -2 : lab.y > CY + R * 0.6 ? 10 : 4;
          return (
            <g key={a.id}>
              <line x1={CX} y1={CY} x2={end.x} y2={end.y} stroke="currentColor" strokeOpacity={0.12} />
              <circle cx={end.x} cy={end.y} r={4} fill={colorHex(a.color)} />
              <text x={lab.x} y={lab.y + dy} textAnchor={anchor} fontSize={13} fontWeight={600} fill="currentColor">
                {a.name}
              </text>
            </g>
          );
        })}
        {hasPrev && (
          <polygon points={scorePolygon(previous!, R, CX, CY)} fill="none" stroke="#FF7F1F" strokeWidth={2} strokeDasharray="5 4" />
        )}
        <polygon points={scorePolygon(current, R, CX, CY)} fill="#BAC841" fillOpacity={0.45} stroke="#2B3A0E" strokeWidth={2} strokeLinejoin="round" />
        {current.map((s, i) => {
          if (s == null) return null;
          const p = axisPoint(i, n, (R * s) / SCORE_MAX, CX, CY);
          return <circle key={axes[i]!.id} cx={p.x} cy={p.y} r={3} fill="#2B3A0E" />;
        })}
      </svg>
      <figcaption className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-4 rounded-sm border-2 border-oliva-profundo bg-broto/50" /> {currentLabel}
        </span>
        {hasPrev && previousLabel && (
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-0 w-4 border-t-2 border-dashed border-laranja" /> {previousLabel}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
