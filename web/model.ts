import { Orbit, inspect } from "./pkg/spm";
export const ev = 1.602176634e-19,
  amu = 1.66053906892e-27,
  tau = 2 * Math.PI;
export const names = [
  "Proton",
  "Electron",
  "Deuteron",
  "Alpha particle",
  "Custom",
];
export const choices = [
  "Magnetic mirror",
  "Uniform magnetic field",
  "Crossed electric and magnetic fields",
  "Magnetic field gradient",
  "Curved magnetic field",
  "Force across a magnetic field",
  "Oscillating electric field",
  "Time-varying magnetic field",
  "Non-uniform electric field",
  "Uniform electric field",
  "Custom fields",
];
// Scenes from here on take their fields from formulas.
export const CURVED = 4,
  FORCE = 5,
  POLAR = 6,
  COMPRESS = 7,
  WAVE = 8,
  ELECTRIC = 9,
  CUSTOM = 10;
export const species = [
  [1.672621926e-27, ev],
  [9.109383714e-31, -ev],
  [3.34358378e-27, ev],
  [6.64465735e-27, 2 * ev],
];
export const defaults = {
  scene: 0,
  ion: 0,
  energy: 1500,
  pitch: 40,
  phase: 0,
  b: 50,
  r: 3,
  l: 1.25,
  x: 0,
  y: 0,
  z: 0,
  ex: 0,
  ey: 0,
  ez: 0,
  m: 1,
  q: 1,
  dt: 0,
  method: 0,
  g: 1,
  // Radius of curvature (m), drive frequency over gyrofrequency, wavelength (m).
  rc: 1,
  w: 0.15,
  wave: 0.8,
  // Uniform mechanical force, eV/m.
  fx: 0,
  fy: 0,
  fz: 0,
  // Custom formulas Ex, Ey, Ez (V/m), Bx, By, Bz (mT).
  f: ["0", "0", "0", "0", "0", "50"],
};
export type Config = typeof defaults;
export type Key = Exclude<keyof Config, "f">;
// Orbit::sample wire order (SI except where indicated).
// 0 t, 1..3 position, 4..6 velocity, 7 energy (eV), 8 speed, 9 |B|,
// 10 parallel, 11 transverse, 12 rho, 13 mu, 14 pitch (degrees),
// 15 work-corrected relative energy residual, 16 h, 17 count, 18 stop,
// 19 bounce period, 20 first turning field, 21 turns, 22..24 B, 25 omega,
// 26..28 E.
export type Row = Float64Array;
const presets: Partial<Config>[] = [
  {},
  { pitch: 78 },
  // Launches have some velocity along B, so that the path is a helix.
  { pitch: 80, ex: 1500 },
  { pitch: 80 },
  { pitch: 45 },
  { pitch: 80, fx: -1500 },
  { pitch: 70, energy: 50, ex: 3000 },
  { pitch: 75, energy: 200, r: 3, w: 0.03, x: 0.15 },
  { pitch: 80, ex: 1500 },
  { pitch: 45, ex: -1000 },
  {
    pitch: 80,
    l: 0,
    f: ["1500*sin(0.6*t)", "0", "0", "0", "0", "50*(1 + 0.5*tanh(x))"],
  },
];
export const preset = (scene: number): Config => ({
  ...defaults,
  scene,
  ...presets[scene],
});
// Starting points for the formula editor. Each is an ideal field.
export const examples: [string, string, Partial<Config>][] = [
  [
    "Magnetic dipole",
    "A planet in miniature. The particle gyrates, bounces between the poles and drifts around the axis.",
    {
      energy: 100,
      pitch: 45,
      x: 1,
      l: 1.2,
      f: [
        "0",
        "0",
        "0",
        "-150*x*z/(x^2+y^2+z^2)^2.5",
        "-150*y*z/(x^2+y^2+z^2)^2.5",
        "50*(x^2+y^2-2*z^2)/(x^2+y^2+z^2)^2.5",
      ],
    },
  ],
  [
    "Tokamak banana orbit",
    "A strong toroidal field with a weaker poloidal field. This particle is trapped on the outer side.",
    {
      energy: 300,
      pitch: 75,
      x: 1.3,
      l: 1.5,
      f: [
        "0",
        "0",
        "0",
        "-150*y/r^2 - 75*z*x/r^2",
        "150*x/r^2 - 75*z*y/r^2",
        "75*(r-1)/r",
      ],
    },
  ],
  [
    "Cyclotron resonance",
    "An electric field oscillating at the proton gyrofrequency drives the orbit steadily outward.",
    {
      energy: 10,
      pitch: 90,
      l: 0.5,
      f: ["500*cos(4.7894*t)", "0", "0", "0", "0", "50"],
    },
  ],
  [
    "Electrostatic wave",
    "A wave travelling along B traps a particle that moves near its phase velocity.",
    {
      energy: 100,
      pitch: 15,
      l: 0.5,
      f: ["0", "0", "200*cos(12.566*z - 1.8*t)", "0", "0", "50"],
    },
  ],
  [
    "Magnetic cusp",
    "The field vanishes at the centre. The moment is not conserved there and the motion becomes irregular.",
    {
      energy: 200,
      pitch: 60,
      x: 0.2,
      l: 0.6,
      f: ["0", "0", "0", "60*x", "60*y", "-120*z"],
    },
  ],
];
const n = (v: number) => String(+v.toPrecision(12));
// The fields of any scene as formulas, with x, y, z in m and t in µs.
export function formulas(c: Config): string[] {
  const { scene, b } = c;
  if (scene === CUSTOM) return c.f;
  const still = ["0", "0", "0"],
    along = ["0", "0", n(b)];
  // Cycles per microsecond of a drive at w times the gyrofrequency.
  const [m, q] = params(c);
  const cycle = `2*pi*${n(+((c.w * Math.abs(q) * b * 1e-9) / m / tau).toPrecision(6))}*t`;
  switch (scene) {
    case 0: {
      const a = (c.r - 1) / c.l ** 2;
      return [
        ...still,
        `-${n(b * a)}*x*z`,
        `-${n(b * a)}*y*z`,
        `${n(b)}*(1 + ${n(a)}*z^2)`,
      ];
    }
    case 3:
      return [...still, "0", "0", `${n(b)}*(1 + 0.5*tanh(${n(2 * c.g)}*x))`];
    case CURVED: {
      const d = `((x + ${n(c.rc)})^2 + z^2)`;
      return [
        ...still,
        `-${n(b * c.rc)}*z/${d}`,
        "0",
        `${n(b * c.rc)}*(x + ${n(c.rc)})/${d}`,
      ];
    }
    case POLAR:
      return [`${n(c.ex)}*sin(${cycle})`, "0", "0", ...along];
    case COMPRESS: {
      // E = (dB/dt)/2 (y, -x, 0) satisfies Faraday's law for a uniform B(t).
      // The factor 500 converts mT/µs to V/m² and halves it.
      const rate = `${n((500 * b * (c.r - 1)) / 2)}*${cycle.slice(0, -2)}*sin(${cycle})`;
      return [
        `${rate}*y`,
        `-${rate}*x`,
        "0",
        "0",
        "0",
        `${n(b)}*(1 + ${n((c.r - 1) / 2)}*(1 - cos(${cycle})))`,
      ];
    }
    case WAVE:
      return [`${n(c.ex)}*cos(2*pi*x/${n(c.wave)})`, "0", "0", ...along];
    case ELECTRIC:
      return [n(c.ex), n(c.ey), n(c.ez), ...still];
    default:
      return [...[c.ex, c.ey, c.ez].map(n), ...along];
  }
}
// Whether a scene has an electric or a magnetic field at all.
const present = (f: string[]) => f.some((s) => !/^[\s0.+-]*$/.test(s));
export const electricIn = (c: Config) => present(formulas(c).slice(0, 3));
export const magneticIn = (c: Config) => present(formulas(c).slice(3));
// A view that holds the orbit of a trial run. An orbit that travels away cannot
// be held, so there the view shows a few gyrations and follows.
function survey(c: Config) {
  const o = build(c),
    first = o.sample();
  let far = 0,
    rho = first[12] || 0;
  const means: number[] = [];
  for (let i = 0; i < 16; i++) {
    const mean = [0, 0, 0];
    for (let j = 0; j < 25; j++) {
      for (let k = 0; k < 10; k++) o.step();
      const s = o.sample();
      if (s[18]) break;
      far = Math.max(far, Math.hypot(s[1], s[2], s[3]));
      if (s[12] < far) rho = Math.max(rho, s[12]);
      for (let a = 0; a < 3; a++) mean[a] += s[1 + a] / 25;
    }
    means.push(Math.hypot(...mean));
  }
  o.free();
  const early = Math.max(...means.slice(0, 8)),
    late = Math.max(...means.slice(8));
  const travels = late > 1.5 * early + rho;
  const size = travels
    ? Math.max(
        4 * rho,
        first[25] ? (2.5 * tau * Math.abs(first[10])) / first[25] : far / 4,
      )
    : Math.max(4 * (first[12] || 0), 1.4 * far);
  return { travels, size: Math.min(1e3, Math.max(1e-4, size)) || 1 };
}
// Half-size of the region in view, m.
export function extent(c: Config, f: Row) {
  const rho = f[12] || 0;
  switch (c.scene) {
    case 0:
      return c.l;
    case CURVED:
      return 1.15 * (c.rc + 2 * rho);
    case POLAR:
      return Math.max(4 * rho, (1.8 * Math.abs(c.ex)) / f[9] / (c.w * f[25]));
    case COMPRESS:
      return Math.max(4 * rho, 1.6 * (Math.hypot(c.x, c.y) + rho));
    case ELECTRIC:
      return Math.min(
        20,
        Math.max(0.05, c.energy / (Math.hypot(c.ex, c.ey, c.ez) || c.energy)),
      );
  }
  return Math.max(
    0.01,
    (rho || 0.1) * 4,
    ((0.5 * Math.abs(f[10] || 0) * tau) / (f[25] || 1e7)) * 5,
  );
}
// Any scene as an editable Custom scene with the same fields and launch.
export function customize({ config: c, size }: Run): Config {
  return {
    ...c,
    scene: CUSTOM,
    f: formulas(c),
    l: c.scene ? Math.min(100, Math.max(0.001, +size.toPrecision(3))) : 0,
    ...(c.scene === FORCE ? {} : { fx: 0, fy: 0, fz: 0 }),
  };
}
export function params(c: Config) {
  const [m, q] = species[c.ion] ?? [c.m * amu, c.q * ev];
  return new Float64Array([
    m,
    q,
    c.energy * ev,
    (c.pitch * tau) / 360,
    (c.phase * tau) / 360,
    c.b / 1000,
    c.scene === 0 ? c.r : 1,
    c.l || 1,
    c.x,
    c.y,
    c.z,
    c.ex,
    c.ey,
    c.ez,
    c.dt * 1e-9,
    c.method,
    c.scene === 3 ? c.g : 0,
    ...(c.scene === FORCE || c.scene === CUSTOM
      ? [c.fx * ev, c.fy * ev, c.fz * ev]
      : [0, 0, 0]),
  ]);
}
export const fmt = (v: number, d = 3) =>
  !isFinite(v)
    ? "—"
    : v === 0
      ? "0"
      : Math.abs(v) < 0.001 || Math.abs(v) >= 1e5
        ? v.toExponential(d - 1)
        : String(+v.toPrecision(d));
export function unit(v: number, u: string) {
  if (!isFinite(v)) return "—";
  const i = v === 0 ? 0 : Math.floor(Math.log10(Math.abs(v)) / 3);
  return i < -4 || i > 3
    ? fmt(v) + " " + u
    : fmt(v / 1000 ** i) +
        " " +
        ["p", "n", "µ", "m", "", "k", "M", "G"][i + 4] +
        u;
}
const build = (c: Config) =>
  c.scene >= CURVED
    ? Orbit.formulas(params(c), formulas(c).join("\n"))
    : new Orbit(params(c));
// The same launch with a given velocity, m/s. Energy, pitch and gyrophase stay
// the stored settings. The basis matches State::launch in the solver.
export function aim(c: Config, v: ArrayLike<number>): Config {
  const o = build(c),
    s = o.sample(),
    b = [s[22], s[23], s[24]],
    size = Math.hypot(...b);
  o.free();
  const n = size ? b.map((x) => x / size) : [0, 0, 1];
  // y × n, or z × n where the field runs along y.
  const side = Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [-n[1], n[0], 0],
    width = Math.hypot(...side);
  const u = side.map((x) => x / width),
    w = [
      n[1] * u[2] - n[2] * u[1],
      n[2] * u[0] - n[0] * u[2],
      n[0] * u[1] - n[1] * u[0],
    ];
  const [along, first, second] = [n, u, w].map(
    (e) => e[0] * v[0] + e[1] * v[1] + e[2] * v[2],
  );
  const across = Math.hypot(first, second),
    speed = Math.hypot(along, across);
  // Rounding removes residue, so that exact angles such as 90 degrees survive.
  const tidy = (x: number) => +x.toPrecision(12);
  const degrees = (y: number, x: number) =>
    tidy((Math.atan2(y, x) * 360) / tau);
  return {
    ...c,
    energy: tidy((params(c)[0] * speed ** 2) / (2 * ev)),
    pitch: degrees(across, along),
    phase:
      across > 1e-9 * speed
        ? tidy((degrees(second, first) + 360) % 360)
        : c.phase,
  };
}
export class Run {
  o: Orbit;
  rows: Row[] = [];
  first: Row;
  current: Row;
  rate: number;
  config: Config;
  stride: number;
  // Parameters in SI, kept because the analysis reads them for every sample.
  p: Float64Array;
  // Half-size of the region worth viewing, m.
  size: number;
  // Whether a custom orbit leaves its neighbourhood, so that the view must follow.
  travels = false;
  constructor(c: Config) {
    this.config = c;
    this.p = params(c);
    this.o = build(c);
    this.current = this.first = this.o.sample();
    this.rows.push(this.first);
    if (c.scene === CUSTOM) {
      const { size, travels } = survey(c);
      this.size = c.l || size;
      this.travels = travels;
    } else this.size = extent(c, this.first);
    const w = this.first[25],
      h = this.first[16];
    this.rate = Math.min(
      24000,
      (w ? (2 * tau) / w : this.size / this.first[8]) / h,
    );
    this.stride = Math.max(1, Math.floor(this.rate / 200));
  }
  advance(n: number) {
    if (this.current[18]) return;
    for (let i = 0; i < n; i++) {
      this.o.step();
      if (i === n - 1 || (this.current[17] + 1 + i) % this.stride === 0) {
        const r = this.o.sample();
        if (
          (r[17] % this.stride === 0 || r[18]) &&
          this.rows.at(-1)![17] !== r[17]
        )
          this.rows.push(r);
        if (r[18]) {
          this.current = r;
          break;
        }
        if (i === n - 1) this.current = r;
      }
    }
    if (this.rows.length > 6000) this.rows.splice(0, this.rows.length - 6000);
  }
  data() {
    return this.rows.at(-1) === this.current
      ? this.rows
      : [...this.rows, this.current];
  }
}
export const methods = ["Boris", "Forward Euler", "RK4"];
export function phase(run: Run, r: Row) {
  const f = run.first;
  if (run.config.scene !== 1 || !f[25] || f[11] < 1e-10 * f[8] || !r[11])
    return NaN;
  const a =
    Math.atan2(r[5], r[4]) -
    Math.atan2(f[5], f[4]) +
    Math.sign(params(run.config)[1]) * f[25] * r[0];
  return Math.atan2(Math.sin(a), Math.cos(a));
}
// Why a configuration cannot run, or an empty string.
export function problem(c: Config): string {
  const numbers = (Object.keys(defaults) as (keyof Config)[]).filter(
    (k) => k !== "f",
  );
  const inside = (v: number, lo: number, hi: number) => v >= lo && v <= hi;
  if (
    !numbers.every((k) => Number.isFinite(c[k])) ||
    ![choices[c.scene], names[c.ion], methods[c.method]].every(Boolean) ||
    !inside(c.energy, 10, 2000) ||
    !inside(c.pitch, 0, 180) ||
    !inside(c.phase, 0, 360) ||
    !inside(c.b, c.scene === 1 ? 0 : 1, 200) ||
    !inside(c.r, 1.1, 10) ||
    !(c.scene === CUSTOM
      ? c.l === 0 || inside(c.l, 0.001, 100)
      : inside(c.l, 0.25, 3)) ||
    ![c.x, c.y, c.z].every((v) => inside(v, -3, 3)) ||
    !inside(c.m, 0.0005, 250) ||
    !inside(c.dt, 0, 10000) ||
    !inside(c.g, -4, 4) ||
    !inside(c.rc, 0.2, 5) ||
    !inside(c.w, 0.005, 0.9) ||
    !inside(c.wave, 0.05, 10) ||
    ![c.ex, c.ey, c.ez, c.fx, c.fy, c.fz].every((v) => inside(v, -1e5, 1e5)) ||
    (c.scene < 2 && [c.ex, c.ey, c.ez].some(Boolean)) ||
    (c.scene === 3 && [c.ex, c.ey, c.ez].some(Boolean))
  )
    return "A value is outside its range.";
  if (Math.abs(c.q) < 1e-6 || Math.abs(c.q) > 10)
    return "The charge must lie between 10⁻⁶ e and 10 e in size.";
  if (c.dt && c.dt < 1e-9) return "Δt must be 0 or at least 10⁻⁹ ns.";
  if (c.scene === 0 && Math.abs(c.z) >= c.l)
    return "The launch must start inside |z₀| < L.";
  const p = params(c);
  if (Math.sqrt((2 * p[2]) / p[0]) >= 29979245.8)
    return "The launch speed must stay below 0.1c.";
  if (c.scene < CURVED) return "";
  if (
    !Array.isArray(c.f) ||
    c.f.length !== 6 ||
    !c.f.every((s) => typeof s === "string" && !s.includes("\n"))
  )
    return "Six field formulas are needed.";
  try {
    build(c).free();
    return "";
  } catch (e) {
    return String(e) + ".";
  }
}
// The scenario named by a theory address such as #theory/curved-magnetic-field.
export const slug = (scene: number) =>
  choices[scene].toLowerCase().replace(/ /g, "-");
export function theoryPage(): number | null {
  const at = location.hash.match(/^#theory\/([a-z-]+)$/)?.[1];
  const scene = choices.findIndex((_, i) => slug(i) === at);
  return scene < 0 ? null : scene;
}
export function load() {
  const page = theoryPage();
  if (page !== null) return preset(page);
  try {
    // Links made before a setting existed take its default.
    const c = {
      ...defaults,
      ...JSON.parse(decodeURIComponent(location.hash.slice(1))),
    };
    if (!problem(c)) return c as Config;
  } catch {}
  return defaults;
}
export { inspect };
