import { Row, Run, tau } from "./model";

// Periodic return of a velocity component. No cyclotron frequency is used.
export function measure(run: Run) {
  const rows = run.data(),
    f = run.first,
    c = run.config;
  const k = Math.abs(c.ex + f[5] * f[9]) > Math.abs(c.ey - f[4] * f[9]) ? 4 : 5;
  let first: Row | undefined,
    last: Row | undefined,
    n = 0,
    diameter = 0;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1],
      b = rows[i];
    if (a[k] <= f[k] && b[k] > f[k]) {
      const part = (f[k] - a[k]) / (b[k] - a[k]);
      last = a.map((v, j) => v + (b[j] - v) * part);
      if (!first) first = last;
      n++;
    }
    diameter = Math.max(diameter, Math.hypot(b[1] - f[1], b[2] - f[2]));
  }
  const t = first && last && n >= 2 ? last[0] - first[0] : NaN;
  return {
    frequency: (n - 1) / t,
    radius: t > 0 ? diameter / 2 : NaN,
    dx: first && last ? (last[1] - first[1]) / t : NaN,
    dy: first && last ? (last[2] - first[2]) / t : NaN,
  };
}
export function prediction(run: Run) {
  const c = run.config,
    f = run.first;
  // r² Bz constant on a mirror line. Evaluate |B| at the end of that line.
  const a = (c.r - 1) / c.l ** 2,
    endR = Math.hypot(c.x, c.y) * Math.sqrt((1 + a * c.z * c.z) / c.r);
  const max = (c.b / 1000) * Math.hypot(c.r, a * c.l * endR);
  const crit = (Math.asin(Math.sqrt(Math.min(1, f[9] / max))) * 360) / tau;
  return {
    crit,
    reflection:
      Math.abs(Math.sin((c.pitch * tau) / 360)) > 1e-10
        ? f[9] / Math.sin((c.pitch * tau) / 360) ** 2
        : NaN,
    max,
  };
}

// The launch basis: u = y × b (or z × b near y) and b × u. Transverse velocity
// relative to E × B turns steadily in it, also where B bends.
const cross = (a: number[], b: number[]) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: number[], b: number[]) =>
  a.reduce((s, v, i) => s + v * b[i], 0);
const scale = (a: number[], k: number) => a.map((v) => v * k);
const sum = (...all: number[][]) =>
  all.reduce((a, b) => a.map((v, i) => v + b[i]));
const size = (a: number[]) => Math.hypot(...a);
const span = (r: Row, i: number) => [r[i], r[i + 1], r[i + 2]];
// E plus the uniform force per unit charge, which drives a drift the same way.
function drive(run: Run, r: Row) {
  const [, q, ...p] = run.p;
  return span(r, 26).map((e, i) => e + p[15 + i] / q);
}
export function guidingCentre(run: Run, r: Row) {
  const b = span(r, 22),
    b2 = dot(b, b),
    [m, q] = run.p;
  if (!b2) return span(r, 1);
  const w = sum(span(r, 4), scale(cross(drive(run, r), b), -1 / b2));
  return sum(span(r, 1), scale(cross(w, b), m / (q * b2)));
}
// Displacement over whole turns of the transverse velocity, which are counted
// without a predicted frequency. With last, only the most recent turn.
export function turns(run: Run, last = false) {
  const rows = run.data();
  // Transverse velocity in the frame of the E × B and force drifts.
  const spin = (r: Row) => {
    const b = span(r, 22),
      b2 = dot(b, b);
    const w = sum(span(r, 4), scale(cross(drive(run, r), b), -1 / b2));
    return sum(w, scale(b, -dot(w, b) / b2));
  };
  const angle = (r: Row) => {
    const b = span(r, 22),
      n = scale(b, 1 / size(b)),
      w = spin(r);
    const u = cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], n);
    return Math.atan2(dot(w, cross(n, u)), dot(w, u));
  };
  let phase = 0,
    old = angle(rows[0]);
  const marks: { row: Row; at: number }[] = [{ row: rows[0], at: 0 }];
  for (let i = 1; i < rows.length; i++) {
    const now = angle(rows[i]);
    const step = Math.atan2(Math.sin(now - old), Math.cos(now - old));
    const next = phase + step,
      mark = marks.length * tau;
    if (Math.abs(next) >= mark && step) {
      const part = (mark - Math.abs(phase)) / Math.abs(step);
      marks.push({
        row: rows[i - 1].map((v, j) => v + (rows[i][j] - v) * part),
        at: i,
      });
    }
    phase = next;
    old = now;
  }
  const end = marks.at(-1)!,
    start = last ? marks.at(-2) : marks[0],
    count = marks.length - 1;
  if (!start || !count) return null;
  const time = end.row[0] - start.row[0];
  return {
    time,
    count,
    middle: rows[Math.floor((start.at + end.at) / 2)],
    velocity: [1, 2, 3].map((i) => (end.row[i] - start.row[i]) / time),
    period: (end.row[0] - marks[0].row[0]) / count,
    // Moment averaged over the first and the latest turn. Its value at one
    // instant ripples with the gyration and is a poor reference. The invariant
    // belongs to the drifting frame, not to the laboratory.
    moments: [1, count].map((k) => {
      const few = rows.slice(marks[k - 1].at, marks[k].at + 1);
      return few.reduce(
        (s, r) => s + (run.p[0] * size(spin(r)) ** 2) / (2 * r[9] * few.length),
        0,
      );
    }),
  };
}
// Leading-order drifts at the guiding centre, by central differences of the field.
export function drifts(run: Run, r: Row) {
  const c = run.config,
    [m, q] = run.p,
    at = guidingCentre(run, r),
    t = r[0];
  const near = (d: number[], s = 0) => {
    const f = run.o.field(at[0] + d[0], at[1] + d[1], at[2] + d[2], t + s);
    return [Array.from(f.slice(0, 3)), Array.from(f.slice(3))];
  };
  const [B, E] = near([0, 0, 0]),
    b2 = dot(B, B),
    b = scale(B, 1 / Math.sqrt(b2));
  const h = 1e-3 * Math.min(r[12] || run.size, run.size);
  const unit = [0, 1, 2].map((i) => [0, 1, 2].map((j) => +(i === j) * h));
  const gradient = unit.map(
    (d) => (size(near(d)[0]) - size(near(scale(d, -1))[0])) / (2 * h),
  );
  const bend = [1, -1].map((s) => {
    const f = near(scale(b, s * h))[0];
    return scale(f, s / size(f) / (2 * h));
  });
  const curvature = sum(...bend);
  // The uniform force per unit charge.
  const push = sum(drive(run, r), scale(span(r, 26), -1));
  const electric = scale(cross(E, B), 1 / b2),
    force = scale(cross(push, B), 1 / b2);
  const par = dot(span(r, 4), b),
    perp = size(
      sum(span(r, 4), scale(b, -par), scale(electric, -1), scale(force, -1)),
    );
  const mu = (m * perp ** 2) / (2 * Math.sqrt(b2));
  const k = 0.1 * r[16];
  const rate = scale(
    sum(near([0, 0, 0], k)[1], scale(near([0, 0, 0], -k)[1], -1)),
    1 / (2 * k),
  );
  const parts = {
    electric,
    gradient: scale(cross(B, gradient), mu / (q * b2)),
    curvature: scale(cross(B, curvature), (m * par ** 2) / (q * b2)),
    force,
    polarization: scale(sum(rate, scale(b, -dot(rate, b))), m / (q * b2)),
  };
  return {
    ...parts,
    total: sum(...Object.values(parts)),
    along: scale(b, par),
  };
}
// Amplitudes of x and y at the drive frequency, by least squares against the
// drive, the measured gyration and a constant.
export function response(run: Run, omega: number) {
  const gyro = turns(run);
  const rows = run.data();
  if (!gyro || rows.at(-1)![0] - rows[0][0] < (0.9 * tau) / omega) return null;
  const w = tau / gyro.period;
  const basis = (t: number) => [
    1,
    Math.cos(omega * t),
    Math.sin(omega * t),
    Math.cos(w * t),
    Math.sin(w * t),
  ];
  const a = basis(0).map(() => [0, 0, 0, 0, 0, 0, 0]);
  for (const r of rows) {
    const v = [...basis(r[0]), r[1], r[2]];
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 7; j++) a[i][j] += v[i] * v[j];
  }
  // Gauss–Jordan elimination. The normal matrix is positive definite.
  for (let i = 0; i < 5; i++) {
    const p = a[i][i];
    a[i] = a[i].map((v) => v / p);
    for (let k = 0; k < 5; k++)
      if (k !== i) {
        const f = a[k][i];
        a[k] = a[k].map((v, j) => v - f * a[i][j]);
      }
  }
  return [5, 6].map((j) => Math.hypot(a[1][j], a[2][j]));
}
// Maxwell's equations that any prescribed pair of fields must satisfy.
export function inconsistencies(run: Run): string[] {
  const c = run.config,
    r = run.first,
    h = 1e-3 * run.size,
    k = 0.1 * r[16];
  const time = r[25] ? tau / r[25] : run.size / r[8];
  let divergence = 0,
    faraday = 0;
  for (let i = 0; i < 12; i++) {
    const x = [0, 1, 2].map(
        (j) =>
          r[1 + j] + 0.3 * run.size * Math.sin(1.7 * i * (j + 1) + j) * +!!i,
      ),
      t = i * 1.3 * time;
    const f = (d: number[], s = 0) =>
      run.o.field(x[0] + d[0], x[1] + d[1], x[2] + d[2], t + s);
    const slope = [0, 1, 2].map((j) => {
      const d = [0, 1, 2].map((l) => +(l === j) * h);
      const [p, m] = [f(d), f(scale(d, -1))];
      return p.map((v, l) => (v - m[l]) / (2 * h));
    });
    const [p, m] = [f([0, 0, 0], k), f([0, 0, 0], -k)];
    const rate = [0, 1, 2].map((j) => (p[j] - m[j]) / (2 * k));
    const div = slope[0][0] + slope[1][1] + slope[2][2];
    const curl = [
      slope[1][5] - slope[2][4],
      slope[2][3] - slope[0][5],
      slope[0][4] - slope[1][3],
    ];
    const steep = size(slope.flatMap((s) => Array.from(s.slice(0, 3))));
    const twist = size([
      ...slope.flatMap((s) => Array.from(s.slice(3))),
      ...rate,
    ]);
    const here = f([0, 0, 0]);
    // Ignore rounding residue against the size of the fields themselves.
    if (steep > (1e-9 * size(Array.from(here.slice(0, 3)))) / h)
      divergence = Math.max(divergence, Math.abs(div) / steep);
    if (twist > (1e-9 * size(Array.from(here.slice(3)))) / h && twist > 1e-9)
      faraday = Math.max(faraday, size(sum(curl, rate)) / twist);
  }
  return [
    divergence > 0.01 && "∇·B ≠ 0, so this B cannot exist",
    faraday > 0.01 && "∇×E ≠ −∂B/∂t, so E and B do not belong together",
  ].filter((s) => s !== false);
}
