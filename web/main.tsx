import { useState, useEffect, useRef, useMemo, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  RotateCcw,
  Play,
  Pause,
  StepForward,
  ChevronDown,
  X,
  ChevronUp,
  BookOpen,
  Link2,
} from "lucide-react";
import { MathText as M, fixed, readout, scientific } from "./type";
import { TheoryPage } from "./theory";
import { Scenarios, fieldsOf } from "./scenarios";
import "./style.css";
import init from "./pkg/spm";
import {
  Run,
  Config,
  names,
  params,
  defaults,
  preset,
  choices,
  slug,
  theoryPage,
  fmt,
  tau,
  ev,
  methods,
  phase,
  load,
  problem,
  inspect,
  Key,
  aim,
  customize,
  examples,
  electricIn,
  magneticIn,
  CURVED,
  FORCE,
  POLAR,
  COMPRESS,
  WAVE,
  ELECTRIC,
  CUSTOM,
} from "./model";
import {
  scene,
  layers,
  electric,
  force,
  magnetic,
  particle,
  velocity,
} from "./scene";
import {
  prediction,
  measure,
  turns,
  drifts,
  inconsistencies,
} from "./analysis";
import { Plot, plots, tabs, firstTab, exportCSV } from "./plot";

// Subscript 0 marks a launch value. Diagnostics show instantaneous values.
const symbols: Record<Exclude<Key, "scene" | "ion" | "method">, string> = {
  energy: "K_0",
  pitch: "\\alpha_0",
  phase: "\\phi_0",
  b: "B_0",
  l: "L",
  r: "R_{\\mathrm m}",
  g: "g",
  x: "x_0",
  y: "y_0",
  z: "z_0",
  dt: "\\Delta t",
  ex: "E_x",
  ey: "E_y",
  ez: "E_z",
  m: "m",
  q: "q",
  rc: "R_{\\mathrm c}",
  w: "\\omega/\\omega_{\\mathrm c}",
  wave: "\\lambda",
  fx: "F_x",
  fy: "F_y",
  fz: "F_z",
};
// One component of a field, typed as a formula and applied on Enter or on
// leaving the box. Feedback follows every keystroke.
function Formula({
  label,
  lead,
  axis,
  value,
  set,
}: {
  label: string;
  lead: string;
  axis: string;
  value: string;
  set: (s: string) => void;
}) {
  const [text, type] = useState(value);
  useEffect(() => type(value), [value]);
  const [error, tex] = inspect(text);
  function apply() {
    if (!error && text !== value) set(text.trim());
  }
  return (
    <div className="formula">
      <M>{lead}</M>
      <textarea
        aria-label={label}
        aria-invalid={!!error}
        rows={1}
        maxLength={400}
        spellCheck={false}
        autoCapitalize="off"
        value={text}
        onChange={(e) => type(e.target.value.replace(/\n/g, " "))}
        onKeyDown={(e) => {
          if (e.key === "Escape") type(value);
          if (e.key === "Enter") {
            e.preventDefault();
            apply();
          }
        }}
        onBlur={apply}
      />
      <M>{"\\hat{\\mathbf " + axis + "}"}</M>
      {error ? (
        <p className="error">{error}. Not applied.</p>
      ) : (
        /[a-z(^*/]/i.test(text) && (
          <p className="preview">
            <M>{tex}</M>
          </p>
        )
      )}
    </div>
  );
}
function Button({
  title,
  children,
  on,
  action,
  className = "",
}: {
  className?: string;
  title: string;
  children: ReactNode;
  on?: boolean;
  action: () => void;
}) {
  return (
    <button
      title={title}
      aria-label={title}
      aria-pressed={on}
      className={(on ? "on " : "") + className}
      onClick={action}
    >
      {children}
    </button>
  );
}
function Pick({
  value,
  list,
  set,
  label,
}: {
  value: number;
  list: string[];
  set: (i: number) => void;
  label: string;
}) {
  return (
    <div className="pick">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => set(+e.target.value)}
      >
        {list.map((s, i) => (
          <option key={i} value={i}>
            {s}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </div>
  );
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3>{title}</h3>
      <table className="readings">
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}
function Reading({
  name,
  symbol,
  value: [value, unit],
}: {
  name: string;
  symbol: string;
  value: [string, string];
}) {
  return (
    <tr>
      <th scope="row">{name}</th>
      <td>
        <M>{symbol}</M>
      </td>
      <td>{scientific(value)}</td>
      <td>{unit}</td>
    </tr>
  );
}
function App() {
  const [c, change] = useState(load),
    [playing, play] = useState(
      () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [runId, restart] = useState(0),
    [speed, setSpeed] = useState(2),
    [show, toggle] = useState({ ...layers, "Guiding centre": c.scene >= 1 }),
    [local, focus] = useState(false),
    [history, trail] = useState(2200),
    [dialog, open] = useState(""),
    [page, turn] = useState(theoryPage),
    [notice, warn] = useState(""),
    [tab, select] = useState(firstTab(c.scene)),
    [expanded, expand] = useState(false),
    // The figure gets the whole height until a plot is asked for.
    [folded, fold] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null),
    view = useRef<ReturnType<typeof scene> | null>(null),
    seen = useRef<{ scene: number; pose: Parameters<typeof scene>[2] } | null>(
      null,
    ),
    menu = useRef<HTMLDetailsElement>(null);
  // A details element does not close itself on a press elsewhere or on Escape.
  useEffect(() => {
    const press = (e: PointerEvent) => {
      if (!menu.current!.contains(e.target as Node)) menu.current!.open = false;
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") menu.current!.open = false;
    };
    // Capture, so that the camera controls cannot swallow the press.
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", key);
    };
  }, []);
  // A theory page has its own address, so Back returns to the simulation.
  useEffect(() => {
    const go = () => turn(theoryPage());
    addEventListener("popstate", go);
    return () => removeEventListener("popstate", go);
  }, []);
  useEffect(() => {
    document.title =
      (page === null ? "" : choices[page] + " – ") + "Single Particle Motion";
    scrollTo(0, 0);
  }, [page]);
  const run = useMemo(() => new Run(c), [c, runId]);
  const [, refresh] = useState(0);
  const speeds = [0.1, 0.5, 1, 2, 5, 10];
  useEffect(() => {
    // A restart or an edited parameter keeps the view. A new scenario does not.
    const last = seen.current;
    const v = scene(
      canvas.current!,
      run,
      last?.scene === c.scene ? last.pose : undefined,
    );
    view.current = v;
    if (!runId && c === defaults) run.advance(Math.floor(run.rate * 6.8));
    refresh((n) => n + 1);
    return () => {
      seen.current = { scene: c.scene, pose: v.controls.pose };
      v.dispose();
      run.o.free();
    };
  }, [run]);
  useEffect(() => {
    let last = performance.now(),
      lastUI = 0,
      id = 0,
      credit = 0;
    function tick(t: number) {
      if (playing && !run.current[18] && !document.hidden) {
        credit += (Math.max(0, t - last) * run.rate * speeds[speed]) / 1000;
        if (credit >= 1) {
          const n = Math.min(Math.floor(credit), 6000);
          run.advance(n);
          credit -= n;
        }
        if (t - lastUI > 65 || run.current[18]) {
          lastUI = t;
          refresh((n) => n + 1);
        }
        if (run.current[18]) play(false);
      }
      last = t;
      view.current?.draw(show, history, local);
      id = requestAnimationFrame(tick);
    }
    const resume = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", resume);
    id = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      cancelAnimationFrame(id);
    };
  }, [run, playing, speed, show, history, local]);
  const r = run.current,
    f = run.first,
    m = !c.scene,
    p = params(c),
    w = r[25],
    crit = prediction(run).crit;
  function start(next: Config, go = playing) {
    warn("");
    change(next);
    restart((i) => i + 1);
    play(go);
    if (next.scene !== c.scene) {
      select(firstTab(next.scene));
      focus(false);
      toggle({ ...show, "Guiding centre": next.scene >= 1 });
    }
  }
  function edit(key: Key, n: number) {
    const next = { ...c, [key]: n };
    apply(custom && ["x", "y", "z"].includes(key) ? steady(next) : next);
  }
  // Custom fields can turn B at the launch. The velocity stays as it was, and
  // the pitch angle and gyrophase follow.
  function steady(next: Config) {
    return problem(next) ? next : aim(next, f.slice(4, 7));
  }
  function launch(i: number, v: number) {
    const next = aim(c, f.slice(4, 7).with(i, v)),
      [least, most] = [10, 2000].map((k) => Math.sqrt((2 * k * ev) / run.p[0]));
    if (next.energy < 10 || next.energy > 2000)
      warn(
        `Not applied. The speed of this particle must lie between ${fmt(least / 1000)} and ${fmt(most / 1000)} km/s, or 10 to 2000 eV.`,
      );
    else apply(next);
  }
  function apply(next: Config) {
    const reason = problem(next);
    if (reason) {
      warn("Not applied. " + reason);
      return;
    }
    start(next, playing || !!r[18]);
  }
  // One property row. A step adds the slider.
  function property(
    k: keyof typeof symbols,
    title: string,
    u: string,
    min: number,
    max: number,
    step?: number,
    symbol = symbols[k],
  ) {
    return (
      <div className="property">
        <label htmlFor={k}>
          {title} <M>{symbol}</M>
        </label>
        <input
          type="number"
          id={k}
          aria-label={title + " " + k + " value"}
          key={c[k]}
          defaultValue={c[k]}
          min={min}
          max={max}
          step="any"
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.value = String(c[k]);
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const a = e.currentTarget;
            if (!a.value || !a.validity.valid)
              warn(
                `Not applied. ${title} accepts ${min} to ${max} ${u}`.trim() +
                  ".",
              );
            else if (+a.value !== c[k]) edit(k, +a.value);
            a.value = String(c[k]);
          }}
        />
        <span className="units">{u}</span>
        {step && (
          <input
            aria-label={title}
            type="range"
            min={min}
            max={max}
            step={step}
            value={c[k]}
            onChange={(e) => edit(k, +e.target.value)}
          />
        )}
      </div>
    );
  }
  const general = c.scene >= CURVED,
    custom = c.scene === CUSTOM;
  const measured = m || general ? null : measure(run);
  const turned =
      general && w
        ? turns(run, [POLAR, COMPRESS, CUSTOM].includes(c.scene))
        : null,
    parts = general && w ? drifts(run, r) : null;
  const hasE = electricIn(c),
    hasB = magneticIn(c);
  const suspect = useMemo(
    () => (c.scene === CUSTOM ? inconsistencies(run) : []),
    [run],
  );
  const gradB =
    c.scene === 3
      ? Math.abs(c.g) * (1 - Math.tanh(2 * c.g * r[1]) ** 2) * p[5]
      : 0;
  const ratio = m ? (r[12] * Math.sqrt(c.r - 1)) / c.l : (r[12] * gradB) / r[9];
  const stopped = [
    "",
    "Escaped at |z| ≥ L",
    "Stopped at 0.1c",
    "Step limit reached",
    "Field undefined here",
  ][r[18]];
  // Launch values fix the displayed precision and SI prefix.
  const period = tau / f[25],
    gyroradius = f[8] / f[25],
    driftScale =
      c.scene === 2
        ? Math.hypot(c.ex, c.ey) / f[9]
        : (f[13] * Math.abs(c.g) * p[5]) / Math.abs(p[1]) / f[9];
  const time = readout(
    r[0],
    isFinite(period) ? 10 * period : run.size / f[8],
    "s",
  );
  const degrees = (v: number): [string, string] => [fixed(v, 1), "°"];
  const warnings = [
    ...suspect,
    !w && c.scene !== ELECTRIC && "B = 0 here, so there is no gyration",
    r[16] * Math.max(w, m ? (Math.abs(p[1]) / p[0]) * p[5] * c.r : 0) > 0.3 &&
      "Gyroperiod under-resolved",
    c.dt > 0 &&
      r[16] *
        r[8] *
        (m ? Math.sqrt(c.r - 1) / c.l : c.scene === 3 ? Math.abs(c.g) : 0) >
        0.1 &&
      "Spatial step is large",
    !r[18] && r[8] > 1.5e7 && "Speed approaching 0.1c",
    c.method === 1 && "Forward Euler gains energy",
    m && ratio > 0.1 && "Gyroradius is large against the mirror scale",
    c.scene === 3 &&
      ratio > 0.1 &&
      "Large orbit, so the drift formula is approximate",
    c.scene === CURVED &&
      f[12] > 0.1 * c.rc &&
      "Large orbit, so the drift formula is approximate",
    (c.scene === POLAR || c.scene === COMPRESS) &&
      c.w > 0.2 &&
      "Fast variation, so the slow-drift formulas are approximate",
    !local &&
      (m || general) &&
      r[12] > 1e-14 &&
      r[12] <
        (m ? c.l : c.scene === CURVED ? c.rc : custom ? run.size : 0) / 100 &&
      "Orbit is small, use Follow to magnify",
  ].filter(Boolean);
  const link =
    location.href.split("#")[0] + "#" + encodeURIComponent(JSON.stringify(c));
  const { E, B, F } = fieldsOf(c);
  // The expression of a field above its controls.
  const law = (name: string, fact = E) =>
    fact && (
      <p className="law">
        <M>{`\\mathbf ${name}=${fact.form}`}</M>
      </p>
    );
  function read(scene: number) {
    play(false);
    window.history.pushState(null, "", "#theory/" + slug(scene));
    turn(scene);
  }
  function leave(scene: number) {
    window.history.pushState(null, "", location.pathname + location.search);
    turn(null);
    if (scene !== c.scene) start(preset(scene), true);
  }
  function showDialog(name: string) {
    play(false);
    open(name);
  }
  return (
    <>
      {page !== null && (
        <TheoryPage
          key={page}
          scene={page}
          live={page === c.scene ? run : null}
          read={read}
          leave={leave}
        />
      )}
      <div className={"app " + (folded ? "folded" : "")} hidden={page !== null}>
        <header>
          <h1>Single Particle Motion</h1>
          <div className="scenario">
            <Scenarios
              value={c.scene}
              choose={(i) => start(preset(i), true)}
              read={read}
            />
            <Button
              title="Theory"
              className="control"
              action={() => read(c.scene)}
            >
              <BookOpen />
              Theory
            </Button>
          </div>
          <div className="tools">
            <Button
              title="Share configuration"
              className="control"
              action={() => showDialog("Share configuration")}
            >
              <Link2 />
              Share
            </Button>
          </div>
        </header>
        <main>
          <aside aria-label="Parameters">
            <h2>
              Parameters
              <Button
                title="Reset defaults"
                action={() => {
                  start(preset(c.scene), true);
                  setSpeed(2);
                  trail(2200);
                  toggle({ ...layers, "Guiding centre": c.scene >= 1 });
                  focus(false);
                  select(firstTab(c.scene));
                }}
              >
                Defaults
              </Button>
            </h2>
            {notice && (
              <p className="notice" role="alert">
                {notice}
              </p>
            )}
            <section>
              <h3>Initial conditions</h3>
              <div className="property wide">
                <span>Species</span>
                <Pick
                  label="Species"
                  list={names}
                  value={c.ion}
                  set={(i) => edit("ion", i)}
                />
              </div>
              {c.ion === 4 && (
                <>
                  {property("m", "Mass", "u", 0.0005, 250)}
                  {property("q", "Charge", "e", -10, 10)}
                </>
              )}
              {property("energy", "Kinetic energy", "eV", 10, 2000, 10)}
              {property("pitch", "Pitch angle", "°", 0, 180, 1)}
              {property("phase", "Gyrophase", "°", 0, 360, 1)}
            </section>
            <section>
              <h3>Initial velocity</h3>
              {["x", "y", "z"].map((axis, i) => {
                const v = f[4 + i],
                  shown = String(
                    Math.abs(v) < 1e-9 * f[8] ? 0 : +(v / 1000).toPrecision(5),
                  );
                return (
                  <div className="property" key={axis}>
                    <label htmlFor={"v" + axis}>
                      Component <M>{`v_${axis}`}</M>
                    </label>
                    <input
                      type="number"
                      id={"v" + axis}
                      aria-label={`Initial velocity ${axis} value`}
                      key={shown}
                      defaultValue={shown}
                      step="any"
                      onFocus={(e) => e.currentTarget.select()}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") e.currentTarget.value = shown;
                        if (e.key === "Enter" || e.key === "Escape")
                          e.currentTarget.blur();
                      }}
                      onBlur={(e) => {
                        const a = e.currentTarget;
                        if (a.value && a.value !== shown)
                          launch(i, 1000 * +a.value);
                        a.value = shown;
                      }}
                    />
                    <span className="units">km/s</span>
                  </div>
                );
              })}
            </section>
            {!custom && c.scene !== ELECTRIC && (
              <section>
                <h3>Magnetic field</h3>
                {law("B", B)}
                {property(
                  "b",
                  m ? "Central field" : "Field strength",
                  "mT",
                  c.scene === 1 ? 0 : 1,
                  200,
                  1,
                )}
                {m && property("r", "Mirror ratio", "", 1.1, 10, 0.1)}
                {m && property("l", "Half-length", "m", 0.25, 3, 0.05)}
                {c.scene === 3 && property("g", "Gradient", "m⁻¹", -4, 4, 0.05)}
                {c.scene === CURVED &&
                  property("rc", "Curvature radius", "m", 0.2, 5, 0.05)}
                {c.scene === COMPRESS &&
                  property("r", "Peak ratio", "", 1.1, 10, 0.1, "B_1/B_0")}
                {c.scene === COMPRESS &&
                  property("w", "Drive rate", "", 0.005, 0.9, 0.005)}
              </section>
            )}
            {c.scene === COMPRESS && (
              <section>
                <h3>Induced electric field</h3>
                {law("E")}
              </section>
            )}
            {(c.scene === 2 || c.scene === ELECTRIC) && (
              <section>
                <h3>Electric field</h3>
                {law("E")}
                {property("ex", "Component", "V/m", -1e5, 1e5)}
                {property("ey", "Component", "V/m", -1e5, 1e5)}
                {property("ez", "Component", "V/m", -1e5, 1e5)}
              </section>
            )}
            {(c.scene === POLAR || c.scene === WAVE) && (
              <section>
                <h3>Electric field</h3>
                {law("E")}
                {property(
                  "ex",
                  "Amplitude",
                  "V/m",
                  -1e5,
                  1e5,
                  undefined,
                  "E_0",
                )}
                {c.scene === POLAR
                  ? property("w", "Drive rate", "", 0.005, 0.9, 0.005)
                  : property("wave", "Wavelength", "m", 0.05, 10, 0.05)}
              </section>
            )}
            {custom && (
              <section className="fields">
                <h3>Fields</h3>
                <Pick
                  label="Example"
                  list={["Load an example", ...examples.map(([name]) => name)]}
                  value={0}
                  set={(i) => {
                    if (!i) return;
                    start({ ...preset(CUSTOM), ...examples[i - 1][2] }, true);
                    view.current?.reset();
                  }}
                />
                {(
                  [
                    ["E", 0, "V/m"],
                    ["B", 3, "mT"],
                  ] as const
                ).map(([name, at, u]) => (
                  <div key={name} role="group" aria-label={name + " formulas"}>
                    <p className="sum">
                      {name === "E" ? "Electric field" : "Magnetic field"}, {u}
                    </p>
                    {["x", "y", "z"].map((axis, i) => (
                      <Formula
                        key={axis}
                        label={name + axis + " formula"}
                        lead={i ? "+" : `\\mathbf ${name}=`}
                        axis={axis}
                        value={c.f[at + i]}
                        set={(s) =>
                          apply(steady({ ...c, l: 0, f: c.f.with(at + i, s) }))
                        }
                      />
                    ))}
                  </div>
                ))}
                <details>
                  <summary>
                    How to write a formula
                    <ChevronDown size={15} />
                  </summary>
                  <p>
                    Use <code>x y z</code> in metres, <code>t</code> in
                    microseconds and <code>r</code> for the distance from the z
                    axis. <code>pi</code> and <code>e</code> are constants.
                  </p>
                  <p>
                    Operators are <code>+ - * / ^</code> and brackets. Angles
                    are in radians.
                  </p>
                  <p>
                    <code>
                      sin cos tan asin acos atan atan2 sinh cosh tanh sech exp
                      ln log10 sqrt abs sign step min max
                    </code>
                  </p>
                  <p>
                    For example, <code>50*(1 + 0.2*cos(2*pi*0.1*t))</code>
                  </p>
                </details>
              </section>
            )}
            {(c.scene === FORCE || custom) && (
              <section>
                <h3>Mechanical force</h3>
                {!custom && law("F", F)}
                {property("fx", "Component", "eV/m", -1e5, 1e5)}
                {property("fy", "Component", "eV/m", -1e5, 1e5)}
                {property("fz", "Component", "eV/m", -1e5, 1e5)}
              </section>
            )}
            {!custom && (
              <button
                className="convert"
                onClick={() => start(customize(run), true)}
              >
                Edit these fields as formulas
              </button>
            )}
            <details
              onToggle={(e) => {
                const el = e.currentTarget;
                if (el.open) el.scrollIntoView({ block: "nearest" });
              }}
            >
              <summary>
                Advanced
                <ChevronDown size={15} />
              </summary>
              {property("x", "Position", "m", -3, 3)}
              {property("y", "Position", "m", -3, 3)}
              {property("z", "Position", "m", -2.99, 2.99)}
              <div className="property wide">
                <span>Integrator</span>
                <Pick
                  label="Integrator"
                  list={methods}
                  value={c.method}
                  set={(i) => edit("method", i)}
                />
              </div>
              {property("dt", "Time step", "ns", 0, 10000)}
              <small>A time step of 0 selects it automatically.</small>
              <div className="property">
                <label htmlFor="trail">Trail length</label>
                <output>{history}</output>
                <span className="units">pts</span>
                <input
                  id="trail"
                  type="range"
                  min="50"
                  max="6000"
                  value={history}
                  onChange={(e) => trail(+e.target.value)}
                />
              </div>
            </details>
          </aside>
          <article>
            <div className="viewbar">
              <span className="state">
                {stopped || (playing ? "Running" : "Paused")}
              </span>
              <code className="clock">
                <M>t</M>
                <span className="equals">=</span>
                <output>{scientific(time[0])}</output> {time[1]}
              </code>
              <span className="spacer" />
              <span className="views" role="group" aria-label="View">
                <span>View</span>
                <Button
                  title="Reset camera"
                  action={() => {
                    focus(false);
                    view.current?.reset();
                  }}
                >
                  Oblique
                </Button>
                {(["x", "y", "z"] as const).map((axis) => (
                  <Button
                    key={axis}
                    title={"View along " + axis}
                    action={() => view.current?.reset(axis)}
                  >
                    <M>{axis}</M>
                  </Button>
                ))}
                <Button
                  title="Roll the view by 90°"
                  action={() => view.current?.controls.roll(Math.PI / 2)}
                >
                  Roll
                </Button>
              </span>
              <Button
                title="Show axes"
                on={show.Axes}
                action={() => toggle({ ...show, Axes: !show.Axes })}
              >
                Axes
              </Button>
              <Button
                title="Show 3D grid"
                on={show["3D grid"]}
                action={() => toggle({ ...show, "3D grid": !show["3D grid"] })}
              >
                Grid
              </Button>
              <Button
                title="Follow particle"
                on={local}
                action={() => focus(!local)}
              >
                Follow
              </Button>
              <details className="menu" ref={menu}>
                <summary>
                  Layers
                  <ChevronDown size={13} />
                </summary>
                <div>
                  {(Object.keys(show) as (keyof typeof layers)[])
                    .filter(
                      (k) =>
                        (!k.startsWith("Electric") || hasE) &&
                        (!k.startsWith("Magnetic") || hasB) &&
                        (k !== "Force F" || c.scene === FORCE || custom) &&
                        (k !== "Ruler" ||
                          [1, 2, 3, CURVED, FORCE, WAVE].includes(c.scene)),
                    )
                    .map((k) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          checked={show[k]}
                          onChange={() => toggle({ ...show, [k]: !show[k] })}
                        />
                        {k.replace(/ [vBEF]$/, "")}
                        {/ [vBEF]$/.test(k) && (
                          <M>{"\\mathbf " + k.slice(-1)}</M>
                        )}
                      </label>
                    ))}
                </div>
              </details>
              <Button
                title="Fullscreen"
                action={() =>
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : canvas.current!.closest("article")!.requestFullscreen()
                }
              >
                Full screen
              </Button>
            </div>
            <div className="viewport">
              <canvas
                ref={canvas}
                tabIndex={0}
                aria-label="3D orbit. Drag or use the arrow keys to rotate, hold Shift to roll, scroll to zoom."
              />
              <div className="legend">
                {(
                  [
                    "Trajectory",
                    ...(hasB ? ["Magnetic field lines" as const] : []),
                    ...(hasE ? ["Electric field lines" as const] : []),
                  ] as const
                ).map((k) => (
                  <button
                    key={k}
                    title={(show[k] ? "Hide " : "Show ") + k.toLowerCase()}
                    aria-label={k}
                    aria-pressed={show[k]}
                    onClick={() => toggle({ ...show, [k]: !show[k] })}
                  >
                    <i
                      className={k === "Trajectory" ? "orbit" : "field"}
                      style={
                        k === "Electric field lines"
                          ? { borderColor: electric }
                          : k === "Trajectory"
                            ? { borderColor: particle }
                            : undefined
                      }
                    />
                    {k}
                    {k === "Magnetic field lines" &&
                      (c.scene === 3 || general) &&
                      ", darker where stronger"}
                  </button>
                ))}
                {show["Guiding centre"] && w > 0 && (
                  <span>
                    <i className="guide" />
                    Guiding centre
                  </span>
                )}
                {show["Electric field E"] && hasE && (
                  <span>
                    <i className="vector" style={{ color: electric }} />
                    Electric field <M>{"\\mathbf E"}</M>
                  </span>
                )}
                {show["Magnetic field B"] && hasB && w > 0 && (
                  <span>
                    <i className="vector" style={{ color: magnetic }} />
                    Magnetic field <M>{"\\mathbf B"}</M>
                  </span>
                )}
                {show["Force F"] &&
                  (c.scene === FORCE || custom) &&
                  (c.fx || c.fy || c.fz) !== 0 && (
                    <span>
                      <i className="vector" style={{ color: force }} />
                      Force <M>{"\\mathbf F"}</M>
                    </span>
                  )}
                {show["Velocity v"] && (
                  <span>
                    <i className="vector" style={{ color: velocity }} />
                    Velocity <M>{"\\mathbf v"}</M>
                  </span>
                )}
              </div>
              {warnings.length > 0 && (
                <ul className="warnings">
                  {warnings.map((s) => (
                    <li key={String(s)}>{s}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="transport">
              <Button title="Restart" action={() => start(c)}>
                <RotateCcw />
              </Button>
              <Button
                title={playing ? "Pause" : "Play"}
                action={() => (r[18] ? start(c, true) : play(!playing))}
              >
                {playing ? (
                  <Pause fill="currentColor" />
                ) : (
                  <Play fill="currentColor" />
                )}
              </Button>
              <Button
                title="Single step"
                action={() => {
                  play(false);
                  run.advance(1);
                  refresh((n) => n + 1);
                }}
              >
                <StepForward />
              </Button>
              <Pick
                label="Playback speed"
                list={speeds.map((n) => n + "×")}
                value={speed}
                set={setSpeed}
              />
              <span className="spacer" />
              <span>{methods[c.method]}</span>
              <code>
                <M>{"\\Delta t"}</M>
                <span className="equals">=</span>
                {scientific(readout(r[16], r[16], "s").join(" "))}
              </code>
              <code className="count">
                {r[17].toLocaleString("en")} {r[17] === 1 ? "step" : "steps"}
              </code>
            </div>
          </article>
          <aside className="right" aria-label="Diagnostics">
            <h2>Diagnostics</h2>
            <Group title="Particle motion">
              <Reading
                name="Kinetic energy"
                symbol="K"
                value={readout(r[7], f[7], "eV")}
              />
              <Reading
                name="Speed"
                symbol="v"
                value={readout(r[8], f[8], "m/s")}
              />
              <Reading
                name="Parallel"
                symbol="v_\parallel"
                value={readout(r[10], f[8], "m/s")}
              />
              <Reading
                name="Perpendicular"
                symbol="v_\perp"
                value={readout(r[11], f[8], "m/s")}
              />
              <Reading
                name="Pitch angle"
                symbol="\alpha"
                value={degrees(r[14])}
              />
            </Group>
            <Group title="Local field">
              <Reading
                name="Field strength"
                symbol="B"
                value={readout(r[9], f[9], "T")}
              />
              <Reading
                name="Larmor radius"
                symbol="\rho_{\mathrm L}"
                value={readout(r[12], gyroradius, "m")}
              />
              <Reading
                name="Gyrofrequency"
                symbol="f_{\mathrm c}"
                value={readout(w / tau, f[25] / tau, "Hz")}
              />
              <Reading
                name="Gyroperiod"
                symbol="T_{\mathrm c}"
                value={readout(tau / w, period, "s")}
              />
              <Reading
                name="Magnetic moment"
                symbol="\mu"
                value={[fmtExp(r[13]), "J/T"]}
              />
            </Group>
            {m && (
              <Group title="Confinement">
                <Reading
                  name="Loss-cone angle"
                  symbol="\alpha_{\mathrm c}"
                  value={degrees(crit)}
                />
                <Reading
                  name="Reflections"
                  symbol="N"
                  value={[String(r[21]), ""]}
                />
                <Reading
                  name="Bounce period"
                  symbol="T_{\mathrm b}"
                  value={readout(r[19], 10 * period, "s")}
                />
                <tr className="cone">
                  <td colSpan={4}>
                    <div
                      role="img"
                      aria-label={`Launch pitch ${c.pitch}°. Loss cones below ${fixed(crit, 1)}° and above ${fixed(180 - crit, 1)}°.`}
                    >
                      <span style={{ width: crit / 1.8 + "%" }} />
                      <span style={{ width: crit / 1.8 + "%", right: 0 }} />
                      <i style={{ left: c.pitch / 1.8 + "%" }} />
                    </div>
                    <p>
                      <span>0°</span>
                      <span>
                        Launch pitch <M>{"\\alpha_0"}</M>, loss cones shaded
                      </span>
                      <span>180°</span>
                    </p>
                  </td>
                </tr>
              </Group>
            )}
            {turned && (
              <Group
                title={
                  [POLAR, COMPRESS, CUSTOM].includes(c.scene)
                    ? "Mean velocity over the last gyration"
                    : "Mean velocity over whole gyrations"
                }
              >
                {(["x", "y", "z"] as const).map((axis, i) => (
                  <Reading
                    key={axis}
                    name={"Along " + axis}
                    symbol={"\\bar v_" + axis}
                    value={readout(
                      turned.velocity[i],
                      Math.hypot(...turned.velocity),
                      "m/s",
                    )}
                  />
                ))}
              </Group>
            )}
            {parts && (
              <Group title="Drift speeds from local theory">
                {(
                  [
                    ["E × B", "v_E", "electric"],
                    ["Grad-B", "v_{\\nabla B}", "gradient"],
                    ["Curvature", "v_\\kappa", "curvature"],
                    ["Polarization", "v_{\\mathrm p}", "polarization"],
                    ["Force", "v_F", "force"],
                  ] as const
                ).map(([name, symbol, key]) => {
                  const speed = Math.hypot(...parts[key]);
                  // Differences of a uniform field leave only rounding residue.
                  return (
                    <Reading
                      key={key}
                      name={name}
                      symbol={symbol}
                      value={
                        speed > 1e-7 * r[8]
                          ? readout(speed, speed, "m/s")
                          : ["0", "m/s"]
                      }
                    />
                  );
                })}
              </Group>
            )}
            {measured && (
              <Group title="Measured over whole gyrations">
                {c.scene === 1 ? (
                  <>
                    <Reading
                      name="Frequency"
                      symbol="f"
                      value={readout(measured.frequency, f[25] / tau, "Hz")}
                    />
                    <Reading
                      name="Orbit radius"
                      symbol="\rho"
                      value={readout(measured.radius, gyroradius, "m")}
                    />
                  </>
                ) : (
                  <>
                    <Reading
                      name="Mean drift, x"
                      symbol="\bar v_x"
                      value={readout(measured.dx, driftScale || f[8], "m/s")}
                    />
                    <Reading
                      name="Mean drift, y"
                      symbol="\bar v_y"
                      value={readout(measured.dy, driftScale || f[8], "m/s")}
                    />
                  </>
                )}
              </Group>
            )}
            <details
              onToggle={(e) => {
                const el = e.currentTarget;
                if (el.open) el.scrollIntoView({ block: "nearest" });
              }}
            >
              <summary>
                More diagnostics
                <ChevronDown size={15} />
              </summary>
              <table className="readings">
                <tbody>
                  <Reading
                    name="Parallel energy"
                    symbol="K_\parallel"
                    value={readout((0.5 * p[0] * r[10] ** 2) / ev, f[7], "eV")}
                  />
                  <Reading
                    name="Perp. energy"
                    symbol="K_\perp"
                    value={readout((0.5 * p[0] * r[11] ** 2) / ev, f[7], "eV")}
                  />
                  <Reading
                    name="Ang. frequency"
                    symbol="\omega_{\mathrm c}"
                    value={[fmtExp(w), "rad/s"]}
                  />
                  {f[13] > 0 && (
                    <Reading
                      name="Relative moment"
                      symbol="\mu/\mu_0"
                      value={[fixed(r[13] / f[13], 5), ""]}
                    />
                  )}
                  {(m || c.scene === 3) && (
                    <Reading
                      name={m ? "Mirror scale" : "Gradient scale"}
                      symbol={
                        m
                          ? "\\rho_{\\mathrm L}\\sqrt a"
                          : "\\rho_{\\mathrm L}B'\\!/B"
                      }
                      value={[fixed(ratio, 4), ""]}
                    />
                  )}
                  {c.scene === 1 && (
                    <Reading
                      name="Phase error"
                      symbol="\Delta\phi"
                      value={[fixed(phase(run, r), 5), "rad"]}
                    />
                  )}
                  <Reading
                    name="Energy residual"
                    symbol="\varepsilon"
                    value={[fmtExp(r[15], 2), ""]}
                  />
                </tbody>
              </table>
              <small>
                <M>{"\\varepsilon=(\\Delta K-W)/K_0"}</M>, with <M>W</M> the
                electric work.
              </small>
            </details>
          </aside>
        </main>
        <div className={"plots " + (expanded ? "expanded" : "")}>
          <div className="plotbar">
            <h2>Plot</h2>
            {!folded && (
              <Pick
                label="Plot"
                list={tabs(c.scene).map((i) => plots[i])}
                value={tabs(c.scene).indexOf(tab)}
                set={(i) => select(tabs(c.scene)[i])}
              />
            )}
            <span className="spacer" />
            <Button title="Export CSV" action={() => exportCSV(run, tab)}>
              Export CSV
            </Button>
            {!folded && (
              <Button title="Expand plot" action={() => expand(!expanded)}>
                {expanded ? "Restore" : "Expand"}
              </Button>
            )}
            {!expanded && (
              <Button
                title={folded ? "Show plot" : "Hide plot"}
                action={() => fold(!folded)}
              >
                {folded ? "Show" : "Hide"}
                {folded ? <ChevronUp /> : <ChevronDown />}
              </Button>
            )}
          </div>
          {!folded && <Plot run={run} tab={tab} />}
        </div>
        {dialog && (
          <dialog
            aria-label={dialog}
            ref={(el) => {
              if (el && !el.open) el.showModal();
            }}
            onCancel={() => open("")}
          >
            <h2>
              {dialog}
              <Button title="Close" action={() => open("")}>
                <X />
              </Button>
            </h2>

            <section>
              <p>
                This link opens the same launch parameters. Playback and camera
                state are not included.
              </p>
              <input
                aria-label="Configuration URL"
                readOnly
                onFocus={(e) => e.target.select()}
                value={link}
              />
              <button
                className="primary"
                onClick={async (e) => {
                  const b = e.currentTarget;
                  try {
                    await navigator.clipboard.writeText(link);
                    b.textContent = "Copied";
                  } catch {
                    b.textContent = "Select the URL and copy manually";
                  }
                }}
              >
                Copy link
              </button>
            </section>
          </dialog>
        )}
      </div>
    </>
  );
}
// Scientific notation at a constant width.
function fmtExp(v: number, digits = 3) {
  return isFinite(v) ? (v ? v.toExponential(digits) : "0") : "—";
}
// A shared link pasted into an open tab changes only the fragment.
addEventListener("hashchange", (e) => {
  if (!(e.oldURL + e.newURL).includes("#theory/")) location.reload();
});
const root = document.getElementById("root")!;
init().then(
  () => createRoot(root).render(<App />),
  () => {
    root.innerHTML =
      '<p class="failed">The simulation could not load. Reload the page, or try a current browser with WebAssembly enabled.</p>';
  },
);
