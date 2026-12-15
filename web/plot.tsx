import { useState, useEffect, useRef } from "react";
import { Run, ev, fmt, phase, Row, CURVED } from "./model";
import { MathText as M, scientific } from "./type";
import { axisTicks, roundRange } from "./plot-axis";
export const plots = [
  "Energy exchange",
  "Position",
  "Parallel velocity",
  "Perpendicular velocity",
  "Kinetic energy",
  "Magnetic moment",
  "Local field",
  "Energy residual",
  "Axial phase space",
  "Gyrophase error",
  "Mirror axis field",
  "Electric field",
];
// Plots offered for a scene.
export const tabs = (scene: number) => [
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8],
  ...(scene === 0 ? [10] : scene === 1 ? [9] : []),
  ...(scene >= CURVED ? [11] : []),
];
export const firstTab = (scene: number) => (scene === 0 ? 0 : 1);
const header =
  "t_s,x_m,y_m,z_m,vx_m_s,vy_m_s,vz_m_s,K_eV,speed_m_s,B_T,vpar_m_s,vperp_m_s,rho_m,mu_J_T,pitch_deg,residual,dt_s,step,stop,bounce_s,first_turn_T,turns,Bx_T,By_T,Bz_T,omega_rad_s,Ex_V_m,Ey_V_m,Ez_V_m,Kpar_eV,Kperp_eV,phase_error_rad";
export function exportCSV(run: Run, tab: number) {
  const factor = run.p[0] / 2 / ev;
  const csv =
    tab === 10
      ? ["z_m,B_axis_T", ...axis(run).map((r) => r.join(","))]
      : [
          header,
          ...run
            .data()
            .map((r) =>
              [...r, r[10] ** 2 * factor, r[11] ** 2 * factor, phase(run, r)]
                .map((x) => (Number.isFinite(x) ? x : ""))
                .join(","),
            ),
        ];
  const url = URL.createObjectURL(
    new Blob([csv.join("\n")], { type: "text/csv" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "spm-" + plots[tab] + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function axis({ config: c }: Run) {
  return Array.from({ length: 201 }, (_, i) => {
    const z = ((i - 100) * c.l) / 100;
    return new Float64Array([
      z,
      (c.b / 1000) * (1 + (c.r - 1) * (z / c.l) ** 2),
    ]);
  });
}
const colors = ["#1f5f94", "#c2421b", "#13735f"];
const dashes = ["", "6 3", "1.5 2.5"];
const tex = String.raw;
// Vertical axis per plot: plain name for assistive text, symbol, unit.
const quantity = [
  ["Energy", "K", tex`\mathrm{eV}`],
  ["Position", "x,\\,y,\\,z", tex`\mathrm{m}`],
  ["Parallel velocity", tex`v_\parallel`, tex`\mathrm{km/s}`],
  ["Perpendicular velocity", tex`v_\perp`, tex`\mathrm{km/s}`],
  ["Kinetic energy", "K", tex`\mathrm{eV}`],
  ["Magnetic moment", tex`\mu`, tex`\mathrm{J/T}`],
  ["Field strength", "B", tex`\mathrm{mT}`],
  ["Energy residual", tex`(\Delta K-W)/K_0`, ""],
  ["Parallel velocity", tex`v_\parallel`, tex`\mathrm{km/s}`],
  ["Gyrophase error", tex`\Delta\phi`, tex`\mathrm{rad}`],
  ["Axial field", "B_z", tex`\mathrm{mT}`],
  ["Electric field", "E", tex`\mathrm{V/m}`],
];
export function Plot({ run, tab }: { run: Run; tab: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [[w, h], resize] = useState([960, 160]);
  const [at, hover] = useState<number[] | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([e]) =>
      resize([e.contentRect.width, e.contentRect.height]),
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const factor = run.p[0] / 2 / ev;
  // Fixed for the run, so the axis does not change unit while time advances.
  const { first } = run,
    scale = first[25] ? 60 / first[25] : run.config.l / first[8],
    [perSecond, timeUnit] =
      scale < 1e-7 ? [1e9, tex`\mathrm{ns}`] : [1e6, tex`\mathrm{\mu s}`];
  const source = tab === 10 ? axis(run) : run.data();
  const overZ = tab === 8 || tab === 10;
  const [name, symbol, unit] = quantity[tab];
  const series = {
    0: [tex`K_\parallel`, tex`K_\perp`],
    1: ["x", "y", "z"],
    11: ["E_x", "E_y", "E_z"],
  }[tab] ?? [symbol];
  const get = (r: Row) => {
    switch (tab) {
      case 0:
        return [factor * r[10] ** 2, factor * r[11] ** 2];
      case 1:
        return [r[1], r[2], r[3]];
      case 2:
      case 8:
        return [r[10] / 1000];
      case 3:
        return [r[11] / 1000];
      case 4:
        return [r[7]];
      case 5:
        return [r[13]];
      case 6:
        return [r[9] * 1000];
      case 7:
        return [r[15]];
      case 9:
        return [phase(run, r)];
      case 11:
        return [r[26], r[27], r[28]];
      default:
        return [r[1] * 1000];
    }
  };
  const xs = source.map((r) =>
      tab === 8 ? r[3] : tab === 10 ? r[0] : r[0] * perSecond,
    ),
    ys = source.map(get);
  const valid = ys.flat().filter(isFinite);
  let lo = Math.min(...valid),
    hi = Math.max(...valid);
  if (!valid.length) {
    lo = 0;
    hi = 1;
  }
  if ((tab === 0 || tab === 4) && lo >= 0 && lo < hi * 0.01) lo = 0;
  if (hi - lo < Math.max(Math.abs(hi) * 1e-3, 1e-30)) {
    const d = Math.abs(hi) * 0.02 || 1;
    lo -= d;
    hi += d;
  }
  const top = 22,
    left = w < 550 ? 62 : 74,
    dx = Math.max(10, w - left - 22),
    dy = Math.max(10, h - top - 40);
  const rows = Math.max(2, Math.round(dy / 34));
  let ystep: number, xstep: number | undefined;
  [lo, hi, ystep] = roundRange(lo, hi, rows);
  let xmin = Math.min(...xs),
    xmax = Math.max(...xs);
  const columns = Math.max(2, Math.floor(dx / 110));
  if (tab === 8 && xmax > xmin)
    [xmin, xmax, xstep] = roundRange(xmin, xmax, columns);
  const span = xmax - xmin || 1;
  const X = (n: number) => left + (dx * (n - xmin)) / span,
    Y = (n: number) => top + (dy * (hi - n)) / (hi - lo);
  let idx = 0,
    dist = Infinity;
  if (at)
    xs.forEach((x, i) => {
      const d = Math.hypot(X(x) - at[0], tab === 8 ? Y(ys[i][0]) - at[1] : 0);
      if (d < dist) {
        dist = d;
        idx = i;
      }
    });
  const xt = axisTicks(xmin, xmin + span, columns, xstep),
    yt = axisTicks(lo, hi, rows, ystep);
  const xsymbol = overZ ? "z" : "t",
    xunit = overZ ? tex`\mathrm{m}` : timeUnit;
  const axisLabel = (s: string, u: string) => s + (u ? tex`\;\,(${u})` : "");
  const bottom = top + dy;
  return (
    <figure className="plot">
      <svg
        ref={ref}
        aria-label={name + " against " + (overZ ? "axial position" : "time")}
        role="img"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            const j = Math.min(
              xs.length - 1,
              Math.max(0, idx + (e.key === "ArrowRight" ? 1 : -1)),
            );
            hover([X(xs[j]), Y(ys[j][0])]);
          }
        }}
        onPointerMove={(e) =>
          hover([e.nativeEvent.offsetX, e.nativeEvent.offsetY])
        }
        onPointerLeave={() => hover(null)}
      >
        {yt.ticks.map((v) => (
          <g key={v}>
            {Y(v) > top + 1 && Y(v) < bottom - 1 && (
              <path className="grid" d={"M" + left + " " + Y(v) + "h" + dx} />
            )}
            <path
              className="tick"
              d={
                "M" +
                left +
                " " +
                Y(v) +
                "h5M" +
                (left + dx) +
                " " +
                Y(v) +
                "h-5"
              }
            />
            <text textAnchor="end" x={left - 8} y={Y(v) + 4}>
              {yt.label(v)}
            </text>
          </g>
        ))}
        {xt.ticks.map((v) => (
          <g key={v}>
            <path
              className="tick"
              d={"M" + X(v) + " " + bottom + "v-5M" + X(v) + " " + top + "v5"}
            />
            <text textAnchor="middle" x={X(v)} y={bottom + 16}>
              {xt.label(v)}
            </text>
          </g>
        ))}
        {valid.length ? (
          ys[0].map((_, j) => (
            <path
              key={j}
              fill="none"
              stroke={colors[j]}
              strokeWidth={1.4}
              strokeLinejoin="round"
              strokeDasharray={dashes[j]}
              d={ys
                .map((v, i) =>
                  isFinite(v[j])
                    ? (i && isFinite(ys[i - 1][j]) ? "L" : "M") +
                      X(xs[i]).toFixed(2) +
                      " " +
                      Y(v[j]).toFixed(2)
                    : "",
                )
                .join("")}
            />
          ))
        ) : (
          <text x={left + 14} y={top + 22}>
            Undefined for this configuration
          </text>
        )}
        <rect className="frame" x={left} y={top} width={dx} height={dy} />
        {at && valid.length > 0 && (
          <g pointerEvents="none">
            <path
              className="cursor"
              d={"M" + X(xs[idx]) + " " + top + "v" + dy}
            />
            {ys[idx].map(
              (v, i) =>
                isFinite(v) && (
                  <circle
                    key={i}
                    cx={X(xs[idx])}
                    cy={Y(v)}
                    r={3}
                    fill="white"
                    stroke={colors[i]}
                    strokeWidth={1.4}
                  />
                ),
            )}
          </g>
        )}
      </svg>
      <span className="ylabel" style={{ top: top + dy / 2 }}>
        <M>{axisLabel(symbol, unit)}</M>
      </span>
      {yt.power !== 0 && (
        <span className="power" style={{ left }}>
          <M>{tex`\times 10^{${yt.power}}`}</M>
        </span>
      )}
      <span className="xlabel" style={{ left: left + dx / 2 }}>
        <M>{axisLabel(xsymbol, xunit)}</M>
      </span>
      {xt.power !== 0 && (
        <span className="power end">
          <M>{tex`\times 10^{${xt.power}}`}</M>
        </span>
      )}
      {series.length > 1 && (
        <span className="key">
          {series.map((s, i) => (
            <span key={s}>
              <svg width={26} height={8} aria-hidden="true">
                <path
                  d="M0 4h26"
                  stroke={colors[i]}
                  strokeWidth={1.5}
                  strokeDasharray={dashes[i]}
                />
              </svg>
              <M>{s}</M>
            </span>
          ))}
        </span>
      )}
      {at && valid.length > 0 && (
        <table
          className="probe"
          style={
            X(xs[idx]) > w / 2
              ? { right: w - X(xs[idx]) + 9, top: top + 8 }
              : { left: X(xs[idx]) + 9, top: top + 8 }
          }
        >
          <tbody>
            {[
              [xsymbol, xs[idx], xunit] as const,
              ...ys[idx].map((v, i) => [series[i], v, unit] as const),
            ].map(([s, v, u]) => (
              <tr key={s}>
                <th scope="row">
                  <M>{s}</M>
                </th>
                <td>{scientific(fmt(v, 5))}</td>
                <td>{u && <M>{u}</M>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </figure>
  );
}
