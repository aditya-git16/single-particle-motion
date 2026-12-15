import { OrthographicCamera, Vector3 } from "three";
import {
  Run,
  tau,
  ev,
  unit,
  electricIn,
  magneticIn,
  CURVED,
  FORCE,
  POLAR,
  COMPRESS,
  WAVE,
  CUSTOM,
} from "./model";
import { guidingCentre } from "./analysis";
import { FreeCamera } from "./camera";
export const layers = {
  Trajectory: true,
  "Magnetic field lines": true,
  "Electric field lines": true,
  "Magnetic field B": true,
  "Electric field E": true,
  "Force F": true,
  "Velocity v": true,
  Axes: true,
  "Corner axes": true,
  Ruler: true,
  "3D grid": false,
  "Floor grid": false,
  "Guiding centre": false,
};
// KaTeX faces, so labels in the figure match the typeset symbols.
const italic = "italic 15px KaTeX_Math",
  axisFont = "italic 21px KaTeX_Math",
  vectorFont = "bold 18px KaTeX_Main",
  mono = '11px "IBM Plex Mono"';
// The two fields take opposite hues, blue and vermilion, and the particle is
// pink-violet. Everything else stays neutral so that it cannot be mistaken.
export const particle = "#c026c9",
  electric = "#e0521a",
  force = "#7b4a12",
  velocity = "#20272e",
  magnetic = "#1f5fbf";
const axisColors = ["#6f7a84", "#6f7a84", "#6f7a84"];
// One length unit for a whole scale, set by the spacing of its ticks.
const scaleFor = (every: number): [number, string] =>
  every >= 0.1
    ? [1, "m"]
    : every >= 1e-4
      ? [1e3, "mm"]
      : every >= 1e-7
        ? [1e6, "µm"]
        : [1e9, "nm"];
export function scene(
  canvas: HTMLCanvasElement,
  run: Run,
  // The orientation and zoom to keep, when the same scenario restarts.
  pose?: FreeCamera["pose"],
) {
  const c = run.config,
    mirror = c.scene === 0;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.001, 1000);
  const ctx = canvas.getContext("2d")!,
    L = run.size;
  // Axes and view refer to the origin where the fields do, else to the launch.
  const general = c.scene >= CURVED,
    home =
      mirror || c.scene === COMPRESS || (c.scene === CUSTOM && !run.travels);
  const center = new Vector3(...(home ? [0, 0, 0] : [c.x, c.y, c.z]));
  const hasB = magneticIn(c),
    hasE = electricIn(c);
  const drift = c.scene >= 2 && c.scene <= WAVE;
  const sense = c.ion === 1 || (c.ion === 4 && c.q < 0) ? -1 : 1;
  const guide = (s: Float64Array) => new Vector3(...guidingCentre(run, s));
  // Guiding centre over the last two gyroperiods, weighted by a raised cosine.
  // The weight is zero at both ends, so samples enter and leave without a jolt,
  // and the gyration averages out. Custom orbits may pass a null, where the
  // guiding centre is undefined, so their own position is averaged.
  function smooth() {
    const now = run.current,
      rows = run.data(),
      mean = new Vector3();
    const place = (s: Float64Array) =>
      c.scene === CUSTOM ? new Vector3(s[1], s[2], s[3]) : guide(s);
    let all = 0,
      lag = 0,
      square = 0,
      rho = 0;
    const moment = new Vector3();
    for (let i = rows.length - 1; i >= 0; i--) {
      const age = now[0] - rows[i][0];
      if (!period || age >= 2 * period) break;
      const weight = Math.sin((Math.PI * age) / (2 * period)) ** 2,
        at = place(rows[i]);
      mean.addScaledVector(at, weight);
      moment.addScaledVector(at, weight * age);
      lag += weight * age;
      square += weight * age * age;
      rho += weight * rows[i][12];
      all += weight;
    }
    if (!all) return { at: place(now), rho: now[12] };
    mean.divideScalar(all);
    lag /= all;
    const spread = square / all - lag * lag;
    if (c.scene === CUSTOM || spread < 1e-9 * period * period)
      return { at: mean, rho: rho / all };
    // The average lies behind by its mean age. The fitted slope brings it
    // forward to the present.
    const back = moment.divideScalar(all).addScaledVector(mean, -lag);
    return {
      at: mean.addScaledVector(back, -lag / spread),
      rho: rho / all,
    };
  }
  function average(since: number, until: number) {
    const mean = new Vector3(),
      rows = run.data();
    let n = 0;
    for (let i = rows.length - 1; i >= 0 && rows[i][0] >= since; i--)
      if (rows[i][0] <= until) {
        mean.add(guide(rows[i]));
        n++;
      }
    return n ? mean.divideScalar(n) : guide(run.current);
  }
  // Drift across B over the last two gyroperiods, for fields without a steady
  // drift. The chord between the averages is judged against B at its middle.
  function recentDrift() {
    const now = run.current,
      turn = tau / now[25];
    const chord = average(now[0] - turn, now[0]).sub(
      average(now[0] - 2 * turn, now[0] - turn),
    );
    const at = run.rows.findLast((s) => s[0] <= now[0] - turn) ?? now;
    const b = new Vector3(at[22], at[23], at[24]).normalize();
    return chord.addScaledVector(b, -chord.dot(b));
  }
  // Outside the mirror the particle leaves any fixed view, so the view glides
  // with its mean motion. Lines, ruler and trail stay fixed in space.
  const launch = guide(run.first),
    begin = home ? center : launch,
    period = run.first[25] ? tau / run.first[25] : 0;
  const course = new Vector3();
  if (!mirror) {
    const f = run.first,
      [, q] = run.p;
    // Drift of the formula scenes, with the motion along a straight B. Without
    // either the view stays put.
    if (c.scene === CURVED) course.set(0, -sense, 0);
    else if (c.scene === FORCE)
      course.set((c.fy * ev) / q / f[9], (-c.fx * ev) / q / f[9], f[10]);
    else if (c.scene === WAVE)
      course.set(0, (-c.ex * Math.cos((tau * c.x) / c.wave)) / f[9], f[10]);
    else if (c.scene === POLAR || c.scene === COMPRESS) course.set(0, 0, f[10]);
    if (!general && period)
      course.set(
        c.ey / f[9],
        -c.ex / f[9] + (c.scene === 3 ? (sense * f[11] * f[12] * c.g) / 2 : 0),
        f[10],
      );
    else if (!general) course.set(f[4], f[5], f[6]);
    // Ignore rounding residue, such as cos 90 degrees.
    if (c.scene !== CURVED && course.length() < 1e-9 * f[8])
      course.set(0, 0, 0);
    course.normalize();
  }
  const along = (["x", "y", "z"] as const).reduce((a, b) =>
    Math.abs(course[b]) > Math.abs(course[a]) ? b : a,
  );
  // Pixels per metre that show the region of half-size L.
  const fit = (w: number, h: number) => Math.min(w / 2.68, h / 1.75) / L;
  function follow() {
    const { at } = smooth();
    const aside = at.clone().sub(begin),
      forward = aside.dot(course);
    aside.addScaledVector(course, -forward);
    if (c.scene === CURVED) aside.set(-c.rc, 0, 0);
    else {
      // A field with its own centre stays put until the particle nears the edge
      // of the screen. Other views follow sooner.
      const [right, up] = controls.screen();
      const w = canvas.clientWidth || 900,
        h = canvas.clientHeight || 550,
        edge = 0.86 / (2 * fit(w, h));
      const reach = home
        ? Math.max(
            Math.abs(aside.dot(right)) / (w * edge),
            Math.abs(aside.dot(up)) / (h * edge),
          )
        : aside.length() / (0.3 * L);
      // Standing still passes into following without a jolt.
      const beyond = Math.max(0, reach - 0.5),
        shift = beyond < 1 ? beyond ** 2 / 2 : reach - 1;
      aside.multiplyScalar(shift / (reach || 1));
    }
    return begin.clone().add(aside).addScaledVector(course, forward);
  }
  // Typical direction and strength of a formula field, from samples around the
  // launch over many gyroperiods. Fixed for the run, so the lines do not jump.
  function typical(isE: boolean) {
    const f = run.first,
      span = f[25] ? tau / f[25] : L / f[8];
    const all: { e: Vector3; t: number }[] = [];
    for (let i = 0; i < 64; i++) {
      const d = i < 32 ? 0 : 0.4 * L;
      const v = run.o.field(
        f[1] + d * Math.sin(2.1 * i),
        f[2] + d * Math.sin(3.7 * i),
        f[3] + d * Math.sin(5.3 * i),
        (i % 32) * 1.37 * span,
      );
      const e = new Vector3(...Array.from(v.slice(isE ? 3 : 0, isE ? 6 : 3)));
      if (isFinite(e.length())) all.push({ e, t: (i % 32) * 1.37 * span });
    }
    all.sort((a, b) => a.e.length() - b.e.length());
    const { e: top, t: when } = all[Math.floor(0.8 * all.length)] ?? {
      e: new Vector3(),
      t: 0,
    };
    // At the launch where possible, since curved fields turn elsewhere.
    const here = new Vector3(
      ...Array.from(f.slice(isE ? 26 : 22, isE ? 29 : 25)),
    );
    const n = (here.length() > 0.1 * top.length() ? here : top)
      .clone()
      .normalize();
    const u = new Vector3(0, 1, 0).cross(n);
    if (u.length() < 0.1) u.set(0, 0, 1).cross(n);
    u.normalize();
    return { n, u, v: n.clone().cross(u), peak: top.length(), when };
  }
  const typicalE = typical(true),
    typicalB = typical(false);
  // Lines of a custom field may run anywhere, so their seeds are chosen to
  // cover the visible volume evenly. As the view moves on, seeds left behind
  // fade out and new ones fade in where a gap has opened. The rest stay.
  type Seed = { x: number[]; born: number; gone: number };
  type Cover = { seeds: Seed[]; place: string; aim: Vector3 };
  const covers: (Cover | null)[] = [null, null],
    fading = 600;
  function cover(isE: boolean, around: Vector3) {
    const { peak, when } = isE ? typicalE : typicalB,
      cell = (hasE && hasB ? 0.5 : 0.42) * L,
      // Lines of E start between those of B, so parallel fields stay apart.
      shift = isE ? 0.5 : 0,
      clock = performance.now();
    const value = (x: number[], t: number) => {
      const f = run.o.field(x[0], x[1], x[2], t);
      return new Vector3(...Array.from(f.slice(isE ? 3 : 0, isE ? 6 : 3)));
    };
    const middle = around.toArray().map((v) => Math.round(v / (2 * cell)) * 2),
      place = middle.join(),
      old = covers[+isE];
    let t = when,
      turned = false;
    if (old) {
      old.seeds = old.seeds.filter((s) => clock < s.gone + fading);
      const first = old.seeds.find((s) => s.gone === Infinity);
      if (first) {
        const now = value(first.x, run.current[0]),
          strong = now.length() > 0.2 * peak;
        turned = strong && Math.abs(now.normalize().dot(old.aim)) < 0.85;
        if (old.place === place && !turned) return old.seeds;
        if (strong) t = run.current[0];
      }
    }
    const far = (x: number[]) =>
      Math.hypot(...x.map((v, a) => v - middle[a] * cell));
    const kept: Seed[] = [],
      leaving: Seed[] = [];
    for (const s of old?.seeds ?? [])
      if (s.gone === Infinity && !turned && far(s.x) < 1.6 * L) kept.push(s);
      else leaving.push({ ...s, gone: Math.min(s.gone, clock) });
    const spots: number[][] = [];
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++)
        for (let k = -3; k <= 3; k++)
          if (Math.hypot(i, j, k) * cell < 1.2 * L)
            spots.push([i, j, k].map((n, a) => (n + shift + middle[a]) * cell));
    spots.sort((a, b) => far(a) - far(b));
    const n = 24,
      width = 2 * n + 1,
      tried = [...kept.map((s) => s.x), ...spots];
    const data = run.o.trace(
      isE,
      Float64Array.from(tried.flat()),
      (1.6 * L) / n,
      n,
      t,
    );
    const taken: number[] = [],
      fresh: Seed[] = [];
    tried.forEach((x, i) => {
      const from = 4 * i * width,
        strength = Math.abs(data[from + 4 * n + 3]);
      if (i >= kept.length) {
        if (!(strength > 0.03 * peak)) return;
        for (let o = 0; o < taken.length; o += 3)
          if (
            Math.hypot(
              x[0] - taken[o],
              x[1] - taken[o + 1],
              x[2] - taken[o + 2],
            ) <
            0.72 * cell
          )
            return;
        fresh.push({ x, born: old ? clock : -Infinity, gone: Infinity });
      }
      for (let k = 0; k < width; k++)
        if (isFinite(data[from + 4 * k]))
          taken.push(...data.slice(from + 4 * k, from + 4 * k + 3));
    });
    const stay = [...kept, ...fresh],
      seeds = [...stay, ...leaving];
    if (stay.length)
      covers[+isE] = { seeds, place, aim: value(stay[0].x, t).normalize() };
    return seeds;
  }
  const point = new Vector3(),
    blue = magnetic,
    ink = "#59636d",
    green = "#087864";
  let dirty = true,
    prev: unknown;
  const controls = new FreeCamera(camera, canvas, () => (dirty = true));
  // The default oblique view, or a view along one coordinate axis.
  const upright = drift && c.scene !== CURVED && c.scene !== COMPRESS,
    flat = c.scene === CUSTOM || c.scene === COMPRESS;
  function reset(axis?: "x" | "y" | "z") {
    const up =
      axis === "y" || (upright && axis !== "x")
        ? [1, 0, 0]
        : flat && axis !== "z"
          ? [0, 0, 1]
          : [0, 1, 0];
    const from = axis
      ? { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[axis]
      : c.scene === CURVED
        ? [0.35, 0.62, 0.85]
        : flat
          ? [0.62, -0.7, 0.42]
          : drift || general
            ? [0.38, 0.5, 0.78]
            : [-0.85, 0.4, mirror ? -0.39 : -0.53];
    controls.look(from, up);
    controls.target.copy(mirror ? center : follow());
  }
  reset();
  if (pose) controls.pose = pose;
  // Canvas text does not trigger a redraw when a web font arrives.
  for (const font of [italic, axisFont, vectorFont, mono])
    document.fonts.load(font).then(() => (dirty = true));
  return {
    reset,
    controls,
    // The middle of the view, for tests of how smoothly it moves.
    middle: () => (mirror ? center.clone() : follow()).toArray(),
    dispose: () => controls.dispose(),
    draw(show: typeof layers, history: number, local: boolean) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight,
        dpr = Math.min(2, devicePixelRatio);
      if (!w || !h) return;
      const key = [
        run.current[17],
        history,
        local,
        w,
        h,
        dpr,
        ...Object.values(show),
      ].join();
      if (!dirty && key === prev) return;
      prev = key;
      dirty = false;
      if (
        canvas.width !== Math.round(w * dpr) ||
        canvas.height !== Math.round(h * dpr)
      ) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const r = run.current,
        focus = new Vector3(r[1], r[2], r[3]);
      const { rho } = smooth();
      // Magnified, the view rides with the guiding centre, so that the particle
      // circles in it. Where the orbit is as large as the region there is none.
      const centred = Math.min(1, Math.max(0, 2 - (2 * r[12]) / L)) || 0;
      const target = local
        ? focus.clone().lerp(r[25] ? guide(r) : focus, centred)
        : mirror
          ? center
          : follow();
      controls.target.copy(target);
      controls.update();
      const scale = local
        ? Math.min(w, h) / Math.max(1e-10, 9 * (rho || L / 5))
        : fit(w, h);
      camera.left = -(camera.right = w / (2 * scale));
      camera.bottom = -(camera.top = h / (2 * scale));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      type P = [number, number];
      function p(x: number, y: number, z: number): P {
        point.set(x, y, z).project(camera);
        return [((1 + point.x) * w) / 2, ((1 - point.y) * h) / 2];
      }
      function line(
        pts: P[],
        color: string,
        width = 1,
        opacity = 1,
        dash: number[] = [],
        fill = false,
      ) {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.setLineDash(dash);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.globalAlpha = opacity;
        ctx.stroke();
        if (fill) {
          ctx.fillStyle = color;
          ctx.globalAlpha = opacity * 0.14;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      function label(t: string, [x, y]: P, color = ink, font = mono) {
        ctx.font = font;
        ctx.textAlign = "center";
        ctx.setLineDash([]);
        ctx.strokeStyle = "white";
        ctx.lineWidth = 4;
        ctx.strokeText(t, x, y);
        ctx.fillStyle = color;
        ctx.fillText(t, x, y);
      }
      function dot([x, y]: P, size: number, color: string) {
        ctx.beginPath();
        ctx.arc(x, y, size, 0, tau);
        ctx.fillStyle = color;
        ctx.fill();
      }
      const arr = (n: number, f: (t: number) => P) =>
        Array.from({ length: n + 1 }, (_, i) => f(i / n));
      const z0 = mirror ? 0 : target.z,
        cx = mirror ? 0 : target.x,
        cy = mirror ? 0 : target.y,
        a = mirror ? (c.r - 1) / L ** 2 : 0;
      const radius = (z: number) => (0.54 * L) / Math.sqrt(1 + a * z * z);
      if (!local) {
        if (show["Floor grid"])
          for (let i = -9; i <= 9; i++) {
            const rule = L / 5,
              [gx, gz] = [cx, z0].map((v) => (Math.round(v / rule) + i) * rule),
              faint = (d: number) =>
                0.11 * Math.min(1, Math.max(0, (1.8 * L - Math.abs(d)) / rule));
            line(
              [
                p(gx, cy - 0.62 * L, z0 - 1.8 * L),
                p(gx, cy - 0.62 * L, z0 + 1.8 * L),
              ],
              ink,
              0.65,
              faint(gx - cx),
            );
            line(
              [
                p(cx - 1.8 * L, cy - 0.62 * L, gz),
                p(cx + 1.8 * L, cy - 0.62 * L, gz),
              ],
              ink,
              0.65,
              faint(gz - z0),
            );
          }
        if (show["Magnetic field lines"] && c.b && mirror) {
          for (const [size, n] of [
            [1, 24],
            [0.66, 14],
            [0.32, 7],
          ]) {
            for (let i = 0; i < n; i++) {
              const theta = (i * tau) / n;
              const curve = arr(90, (t) => {
                const z = z0 + L * (2 * t - 1),
                  d = radius(z) * size;
                return p(cx + d * Math.cos(theta), cy + d * Math.sin(theta), z);
              });
              const opacity = size === 1 ? 0.5 : 0.3;
              line(curve, blue, size === 1 ? 1.05 : 0.8, opacity);
              if (i % 4 === 0 && size === 1) {
                const j = i % 8 ? 22 : 68;
                const [x, y] = curve[j],
                  ang = Math.atan2(y - curve[j - 1][1], x - curve[j - 1][0]);
                line(
                  [-0.45, 0, 0.45].map((t) =>
                    t === 0
                      ? [x, y]
                      : [x - 6 * Math.cos(ang + t), y - 6 * Math.sin(ang + t)],
                  ),
                  blue,
                  1.2,
                  0.65,
                );
              }
            }
          }
        }
        if (mirror)
          for (const t of [-1, 0, 1]) {
            const z = t * L,
              d = radius(z);
            const ring = (s: number) =>
              arr(120, (u) =>
                p(s * d * Math.cos(tau * u), s * d * Math.sin(tau * u), z),
              );
            line(ring(1), blue, 1, t ? 0.72 : 0.33, t ? [] : [3, 5], !!t);
            if (t) {
              line(ring(1.08), blue, 0.8, 0.58);
              for (let i = 0; i < 48; i++)
                line(
                  [1, 1.08].map((s) =>
                    p(
                      s * d * Math.cos((tau * i) / 48),
                      s * d * Math.sin((tau * i) / 48),
                      z,
                    ),
                  ),
                  blue,
                  0.7,
                  0.43,
                );
              // Above the ring on screen. Seen end-on, name the near end only.
              const [x, y] = ring(1.08).reduce((a, b) => (b[1] < a[1] ? b : a));
              const [near, far] = [p(0, 0, L), p(0, 0, -L)];
              const apart = Math.hypot(near[0] - far[0], near[1] - far[1]) > 24;
              if (apart || t * (camera.position.z - target.z) > 0)
                label(t < 0 ? "−L" : "+L", [x, y - 9], ink, italic);
            }
          }
        if (!show.Axes && mirror)
          line([p(0, 0, -1.2 * L), p(0, 0, 1.2 * L)], ink, 1, 0.6, [4, 5]);
      }
      // Lines of any field, traced from seeds on a lattice fixed in space. The
      // lattice lies across the typical direction of the field.
      function fieldLines(isE: boolean) {
        const { n, u, v, peak } = isE ? typicalE : typicalB;
        if (!peak) return;
        const ring = c.scene === CURVED,
          free = c.scene === CUSTOM;
        const gap = (
          ring
            ? [0.14, 0.45]
            : isE
              ? [0.3, 0.6]
              : hasE && hasB
                ? [0.42, 0.42]
                : [0.34, 0.34]
        ).map((k) => k * L);
        const half = ring ? [0.3 * L, 0.7 * L] : [0.95 * L, 0.95 * L];
        const seat = ring ? center.clone().setY(target.y) : target;
        const from = seat.clone().sub(center);
        const [su, sv, sn] = [u, v, n].map((e) => from.dot(e));
        // Straight lines are drawn about the middle of the view. Their
        // arrowheads stay fixed in space.
        const straight = !free && !ring && !(isE && c.scene === COMPRESS);
        const plane = straight ? sn : Math.round(sn / (0.6 * L)) * 0.6 * L;
        const chosen = free ? cover(isE, target) : [],
          clock = performance.now();
        const seeds: number[] = chosen.flatMap((s) => s.x),
          fades: number[] = chosen.map((s) =>
            Math.min(
              1,
              (clock - s.born) / fading,
              Math.max(0, 1 - Math.max(0, clock - s.gone) / fading),
            ),
          ),
          odd: number[] = chosen.map((s) => {
            const [i, j, k] = s.x.map((v) => Math.round(v / (0.42 * L)));
            return +((i + j + k) % 3 === 0);
          });
        // Keep drawing while any line fades, also when paused.
        if (fades.some((v) => v < 1)) dirty = true;
        if (!free)
          for (
            let i = Math.ceil((su - half[0]) / gap[0]);
            i * gap[0] <= su + half[0];
            i++
          )
            for (
              let j = Math.ceil((sv - half[1]) / gap[1]);
              j * gap[1] <= sv + half[1];
              j++
            ) {
              seeds.push(
                ...center
                  .clone()
                  .addScaledVector(u, i * gap[0])
                  .addScaledVector(v, j * gap[1])
                  .addScaledVector(n, plane)
                  .toArray(),
              );
              fades.push(
                Math.min(
                  1,
                  (ring ? 0.15 : 0) +
                    (half[0] - Math.abs(i * gap[0] - su)) / gap[0],
                  (half[1] - Math.abs(j * gap[1] - sv)) / gap[1],
                ),
              );
              odd.push(Math.abs(i + j) % 2);
            }
        if (!seeds.length) return;
        const each = free ? 64 : 40,
          ds = (ring ? Math.PI * c.rc * 1.2 : (free ? 2.2 : 1.5) * L) / each;
        const data = run.o.trace(
          isE,
          Float64Array.from(seeds),
          ds,
          each,
          run.current[0],
        );
        const toward = camera.position.clone().sub(target).normalize();
        const width = 2 * each + 1,
          color = isE ? electric : blue;
        fades.forEach((fade, k) => {
          const pts: (P | null)[] = [],
            levels: number[] = [];
          for (let i = 0; i < width; i++) {
            const o = 4 * (k * width + i);
            const strength = data[o + 3];
            pts.push(
              isFinite(strength) && strength
                ? p(data[o], data[o + 1], data[o + 2])
                : null,
            );
            // Darker where stronger, in steps so that equal parts join up.
            const shade = 0.75 * Math.sqrt(Math.abs(strength) / peak);
            // Paler with distance from the viewer, which separates front and back.
            const off = new Vector3(data[o], data[o + 1], data[o + 2]).sub(
                target,
              ),
              near = off.dot(toward);
            // Custom lines end in a soft edge, so that they glide into view.
            const soft = free
              ? Math.min(1, Math.max(0, (1.75 * L - off.length()) / (0.6 * L)))
              : 1;
            const depth = Math.min(1, Math.max(0.25, 0.72 + (0.5 * near) / L));
            levels.push(
              Math.round(20 * Math.min(0.85, shade) * depth * soft) / 20,
            );
          }
          // Cut where the line bends faster than the tracing resolves, as it does
          // beside a singular axis.
          for (let i = 1; i < width - 1; i++) {
            const o = 4 * (k * width + i);
            const [a, b] = [0, 4].map((s) =>
              [0, 1, 2].map((j) => data[o + s + j] - data[o + s + j - 4]),
            );
            if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0.6 * ds * ds)
              pts[i] = null;
          }
          const solid = pts.filter((q) => !!q);
          if (solid.length < 2) return;
          const [x0, y0] = solid[0];
          const opposite = data[4 * (k * width + each) + 3] < 0 ? -1 : 1;
          if (solid.every(([x, y]) => Math.hypot(x - x0, y - y0) < 8)) {
            // End-on: a dot points at the viewer, a cross points away.
            const o = Math.min(1, 1.6 * fade * levels[each]);
            if (o < 0.02) return;
            const i = 4 * (k * width + each);
            const way = new Vector3(
              data[i + 4] - data[i],
              data[i + 5] - data[i + 1],
              data[i + 6] - data[i + 2],
            ).multiplyScalar(opposite);
            line(
              arr(16, (t) => [
                x0 + 4 * Math.cos(tau * t),
                y0 + 4 * Math.sin(tau * t),
              ]),
              color,
              1,
              o,
            );
            if (way.dot(camera.position.clone().sub(target)) > 0) {
              ctx.globalAlpha = o;
              dot([x0, y0], 1.3, color);
              ctx.globalAlpha = 1;
            } else
              for (const s of [-1, 1])
                line(
                  [
                    [x0 - 2.8, y0 - 2.8 * s],
                    [x0 + 2.8, y0 + 2.8 * s],
                  ],
                  color,
                  1,
                  o,
                );
            return;
          }
          let part: P[] = [];
          for (let i = 0; i < width; i++) {
            const q = pts[i];
            if (q) part.push(q);
            if (!q || levels[i] !== levels[i + 1] || i === width - 1) {
              if (part.length > 1)
                line(part, color, 1.15, fade * levels[i ? i - 1 : 0]);
              part = q ? [q] : [];
            }
          }
          if (odd[k]) return;
          if (straight) {
            const o = 4 * (k * width + each),
              middle = new Vector3(data[o], data[o + 1], data[o + 2]);
            const step = new Vector3(data[o + 4], data[o + 5], data[o + 6]).sub(
              middle,
            );
            const way = step.dot(n) * data[o + 7] < 0 ? -1 : 1,
              reach = 1.5 * L,
              pitch = 1.2 * L;
            const [tail, head] = [-1, 1].map((s) => {
              const q = middle.clone().addScaledVector(n, s * way * reach);
              return p(q.x, q.y, q.z);
            });
            const size = Math.hypot(head[0] - tail[0], head[1] - tail[1]);
            const [ux, uy] = [
              (head[0] - tail[0]) / size,
              (head[1] - tail[1]) / size,
            ];
            for (
              let m = Math.ceil((sn - reach) / pitch);
              m * pitch <= sn + reach;
              m++
            ) {
              const d = m * pitch - sn,
                q = middle.clone().addScaledVector(n, d),
                [X, Y] = p(q.x, q.y, q.z);
              line(
                [-1, 0, 1].map((s) =>
                  s
                    ? [X - 6 * ux - 2.6 * s * uy, Y - 6 * uy + 2.6 * s * ux]
                    : [X, Y],
                ),
                color,
                1.4,
                Math.min(1, 1.7 * fade * levels[each]) *
                  Math.min(1, (reach - Math.abs(d)) / (0.3 * L)),
              );
            }
            return;
          }
          for (const i of [0.2, 0.47, 0.74].map((f) => Math.round(f * width))) {
            const [a, b] = [pts[i - 1], pts[i]];
            if (!a || !b) continue;
            const size = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (size < 1) continue;
            const way = Math.sign(data[4 * (k * width + i) + 3]);
            const [ux, uy] = [
              (way * (b[0] - a[0])) / size,
              (way * (b[1] - a[1])) / size,
            ];
            line(
              [-1, 0, 1].map((s) =>
                s
                  ? [b[0] - 6 * ux - 2.6 * s * uy, b[1] - 6 * uy + 2.6 * s * ux]
                  : b,
              ),
              color,
              1.4,
              Math.min(1, 1.7 * fade * levels[i]),
            );
          }
        });
      }
      // Three walls behind the scene, ruled at round coordinates. The walls move
      // with the view and the rules stay fixed in space.
      function grid() {
        // Half-widths along x, y and z that fit the default view of each scene.
        const half = local
          ? [1, 1, 1].map((k) => (k * 0.3 * Math.min(w, h)) / scale)
          : (mirror
              ? [0.56, 0.56, 1.1]
              : c.scene === CURVED
                ? [1, 0.45, 1]
                : flat
                  ? [0.8, 0.8, 0.5]
                  : upright
                    ? [0.5, 0.8, 0.6]
                    : [0.6, 0.5, 0.6]
            ).map((k) => k * L);
        const rough = Math.max(
            Math.max(...half) / 4,
            60 / (scale * camera.zoom),
          ),
          ten = 10 ** Math.floor(Math.log10(rough)),
          every = [1, 2, 5, 10].find((k) => k * ten >= rough)! * ten;
        const look = camera.position.clone().sub(target);
        const mid = target.toArray(),
          back = look.toArray().map((k) => (k > 0 ? -1 : 1));
        const spot = (v: number[]) => p(v[0], v[1], v[2]);
        const rules = mid.map((m, k) => {
          const all: number[] = [];
          for (
            let i = Math.ceil((m - half[k]) / every);
            i * every <= m + half[k];
            i++
          )
            all.push(i * every);
          return all;
        });
        for (let k = 0; k < 3; k++) {
          const [a, b] = [(k + 1) % 3, (k + 2) % 3];
          for (const [i, j] of [
            [a, b],
            [b, a],
          ]) {
            // Lines along j at fixed i, on the wall across k.
            const rule = (at: number, strong: boolean) =>
              line(
                [-1, 1].map((s) => {
                  const q = [...mid];
                  q[k] += back[k] * half[k];
                  q[i] = at;
                  q[j] += s * half[j];
                  return spot(q);
                }),
                ink,
                strong ? 0.9 : 0.65,
                strong ? 0.42 : 0.2,
              );
            rules[i].forEach((at) => rule(at, false));
            rule(mid[i] - half[i], true);
            rule(mid[i] + half[i], true);
          }
        }
        // Number the lowest outer edge along each axis. On an outer edge exactly
        // one of the two adjoining walls is drawn.
        const heart = spot(mid);
        for (let k = 0; k < 3; k++) {
          const [a, b] = [(k + 1) % 3, (k + 2) % 3];
          const edges = [
            [back[a], -back[b]],
            [-back[a], back[b]],
          ].map(([i, j]) => (at: number) => {
            const q = [...mid];
            q[a] += i * half[a];
            q[b] += j * half[b];
            q[k] = at;
            return spot(q);
          });
          const edge = edges.reduce((a, b) =>
            b(mid[k])[1] > a(mid[k])[1] ? b : a,
          );
          const [e0, e1] = [edge(mid[k] - half[k]), edge(mid[k] + half[k])];
          const long = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
          if (long < 60) continue;
          let [nx, ny] = [(e1[1] - e0[1]) / long, (e0[0] - e1[0]) / long];
          const m = edge(mid[k]);
          if (nx * (m[0] - heart[0]) + ny * (m[1] - heart[1]) < 0)
            [nx, ny] = [-nx, -ny];
          const [factor, name] = scaleFor(every);
          const skip = Math.ceil((46 * 2 * half[k]) / (long * every));
          for (const at of rules[k]) {
            if (Math.round(at / every) % skip) continue;
            const [x, y] = edge(at);
            const text = String(+(at * factor).toPrecision(6)).replace(
              "-",
              "−",
            );
            label(text, [x + 16 * nx, y + 12 * ny + 4]);
          }
          label(
            "xyz"[k] + " (" + name + ")",
            [
              Math.min(w - 26, Math.max(26, m[0] + 40 * nx)),
              Math.min(h - 8, m[1] + 30 * ny + 4),
            ],
            axisColors[k],
          );
        }
      }
      // Straight parallel lines along the unit vector n, on a lattice fixed in
      // space and spaced by gapU and gapV along the transverse directions u, v.
      function uniformLines(
        [u, v, n]: Vector3[],
        [gapU, gapV]: number[],
        color: string,
        shade: (at: Vector3) => number,
        // Spacing and offset of the arrowheads along a line.
        pitch = 1.2 * L,
        offset = 0,
      ) {
        const reach = 1.3 * L,
          from = target.clone().sub(center);
        const [su, sv, sn] = [u, v, n].map((e) => from.dot(e));
        const [halfU, halfV] = [u, v].map(
          (e) => (0.62 + 0.85 * Math.abs(course.dot(e))) * L,
        );
        const toViewer = camera.position.clone().sub(target).dot(n) > 0;
        for (
          let i = Math.round((su - halfU) / gapU);
          i <= Math.round((su + halfU) / gapU);
          i++
        )
          for (
            let j = Math.round((sv - halfV) / gapV);
            j <= Math.round((sv + halfV) / gapV);
            j++
          ) {
            // Fade at the edges so that lines do not pop in and out.
            const edge = Math.min(
              1,
              (halfU - Math.abs(i * gapU - su)) / gapU,
              (halfV - Math.abs(j * gapV - sv)) / gapV,
            );
            if (edge <= 0) continue;
            const foot = center
              .clone()
              .addScaledVector(u, i * gapU)
              .addScaledVector(v, j * gapV);
            const opacity = Math.min(1, shade(foot)) * edge;
            const at = (d: number) => {
              const q = foot.clone().addScaledVector(n, d);
              return p(q.x, q.y, q.z);
            };
            const [tail, head] = [at(sn - reach), at(sn + reach)];
            const size = Math.hypot(head[0] - tail[0], head[1] - tail[1]);
            if (size < 8) {
              // End-on: a dot points at the viewer, a cross points away.
              const [X, Y] = at(sn),
                o = Math.min(1, 1.6 * opacity);
              line(
                arr(16, (t) => [
                  X + 4 * Math.cos(tau * t),
                  Y + 4 * Math.sin(tau * t),
                ]),
                color,
                1,
                o,
              );
              ctx.globalAlpha = o;
              if (toViewer) dot([X, Y], 1.3, color);
              ctx.globalAlpha = 1;
              if (!toViewer)
                for (const k of [-1, 1])
                  line(
                    [
                      [X - 2.8, Y - 2.8 * k],
                      [X + 2.8, Y + 2.8 * k],
                    ],
                    color,
                    1,
                    o,
                  );
              continue;
            }
            line([tail, head], color, 1.15, opacity);
            if ((i + j) % 2) continue;
            // Arrowheads are fixed in space, so motion along a line shows too.
            const shift = offset + (i % 2 ? pitch / 2 : 0);
            const [ux, uy] = [
              (head[0] - tail[0]) / size,
              (head[1] - tail[1]) / size,
            ];
            for (
              let m = Math.ceil((sn - reach - shift) / pitch);
              shift + m * pitch <= sn + reach;
              m++
            ) {
              const [X, Y] = at(shift + m * pitch);
              line(
                [-1, 0, 1].map((k) =>
                  k
                    ? [X - 6 * ux - 2.6 * k * uy, Y - 6 * uy + 2.6 * k * ux]
                    : [X, Y],
                ),
                color,
                1.2,
                Math.min(1, 1.7 * opacity) *
                  Math.min(
                    1,
                    (reach - Math.abs(shift + m * pitch - sn)) / (0.3 * L),
                  ),
              );
            }
          }
      }
      if (show["Magnetic field lines"] && c.b && !mirror && !general)
        uniformLines(
          [0, 1, 2].map((i) => new Vector3().setComponent(i, 1)),
          [0.3 * L, 0.3 * L],
          blue,
          // Grad-B lines are parallel, so shade them by relative strength.
          (at) =>
            0.5 *
            (c.scene === 3 ? 1 + 0.5 * Math.tanh(2 * c.g * at.x) : 1) ** 3,
        );
      const e = new Vector3(c.ex, c.ey, c.ez);
      if (show["Electric field lines"] && e.length() && !general) {
        // Close together along the drift and sparser across it, so that the
        // two sets of lines stay readable on top of each other.
        const n = e.normalize();
        let u = course.clone().addScaledVector(n, -course.dot(n));
        if (u.length() < 1e-6)
          u =
            new Vector3(0, 0, 1).cross(n).length() > 1e-6
              ? new Vector3(0, 0, 1).cross(n)
              : new Vector3(1, 0, 0);
        u.normalize();
        uniformLines(
          [u, n.clone().cross(u), n],
          [0.3 * L, 0.6 * L],
          electric,
          () => 0.7,
          // Arrowheads fall between the magnetic lines, not on them.
          0.6 * L,
          0.15 * L,
        );
      }
      if (general) {
        if (show["Magnetic field lines"] && hasB) fieldLines(false);
        if (show["Electric field lines"] && hasE) fieldLines(true);
      }
      if (show["3D grid"]) grid();
      if (show.Ruler && course.length()) {
        // Beside the orbit, parallel to the axis of greatest mean motion.
        const side = along === "x" || along === "z" ? "y" : "x";
        const spot = (d: number) => {
          const v = target.clone();
          v[side] -= (0.62 + 0.75 * Math.abs(course[side])) * L;
          v[along] = d;
          return p(v.x, v.y, v.z);
        };
        const px = scale * camera.zoom,
          rough = 90 / px,
          ten = 10 ** Math.floor(Math.log10(rough)),
          every = [1, 2, 5, 10].find((n) => n * ten >= rough)! * ten;
        const mid = target[along],
          wide = Math.min(1.1 * L, Math.max(w, h) / px);
        const [a, b] = [spot(mid - wide), spot(mid + wide)];
        const size = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (size > 120) {
          line([a, b], ink, 1, 0.9);
          const [nx, ny] = [(b[1] - a[1]) / size, (a[0] - b[0]) / size],
            flip = ny < 0 ? -1 : 1;
          // One unit for the whole ruler, set by the spacing of its ticks.
          const [factor, name] = scaleFor(every);
          const mark = (d: number) =>
            String(+(d * factor).toPrecision(6)).replace("-", "−") + " " + name;
          const near = (every * size) / (2 * wide) < 46 ? 2 : 1;
          for (
            let i = Math.ceil((mid - wide) / every);
            i * every <= mid + wide;
            i++
          ) {
            const [x, y] = spot(i * every),
              soft = Math.min(
                1,
                (wide - Math.abs(i * every - mid)) / (0.15 * wide),
              );
            line(
              [
                [x, y],
                [x + 7 * flip * nx, y + 7 * flip * ny],
              ],
              ink,
              1,
              soft,
            );
            // Clear of the line at any angle, and of the corner axes.
            const text = (i ? "" : along + " = ") + mark(i * every),
              gap = 18 + 3.4 * text.length * Math.abs(nx);
            const corner = show["Corner axes"] && x < 110 && y > h - 110;
            if (i % near === 0 && !corner) {
              ctx.globalAlpha = soft;
              label(text, [x + gap * flip * nx, y + gap * flip * ny + 4]);
              ctx.globalAlpha = 1;
            }
          }
        }
      }
      if (show.Axes) {
        // Through the origin of a field that has one. A view that travels takes
        // its axes along, where they show directions, and the ruler gives the
        // coordinates.
        const at =
          local || course.length() || !home ? target.clone() : center.clone();
        const span = local ? (0.42 * Math.min(w, h)) / scale : 0.74 * L;
        for (let i = 0; i < 3; i++) {
          const reach = i === 2 && mirror && !local ? 1.3 * L : span;
          const end = (t: number) =>
            p(
              ...(at
                .clone()
                .addScaledVector(new Vector3().setComponent(i, 1), t * reach)
                .toArray() as [number, number, number]),
            );
          const [from, o, tip] = [end(-1), end(0), end(1)];
          // Keep the arrowhead and its label on screen when zoomed or tilted.
          const room = (c0: number, c1: number, size: number) =>
            c1 > c0 ? (size - 30 - c0) / (c1 - c0) : (30 - c0) / (c1 - c0);
          const inside =
            o[0] > 30 && o[0] < w - 30 && o[1] > 30 && o[1] < h - 30;
          const t = inside
            ? Math.min(
                1,
                ...[room(o[0], tip[0], w), room(o[1], tip[1], h)].filter(
                  isFinite,
                ),
              )
            : 1;
          const to: P = [
            o[0] + t * (tip[0] - o[0]),
            o[1] + t * (tip[1] - o[1]),
          ];
          const size = Math.hypot(to[0] - o[0], to[1] - o[1]);
          // Seen end-on an axis is a point. The corner axes still name it.
          if (size < 24) continue;
          const [ux, uy] = [(to[0] - o[0]) / size, (to[1] - o[1]) / size];
          line([from, o], axisColors[i], 1, 0.55, [4, 4]);
          line([o, to], axisColors[i], 1.6, 0.95);
          line(
            [-1, 0, 1].map((k) =>
              k
                ? [to[0] - 10 * ux - 4 * k * uy, to[1] - 10 * uy + 4 * k * ux]
                : to,
            ),
            axisColors[i],
            1.6,
            0.95,
          );
          const spot: P = [to[0] + 14 * ux, to[1] + 14 * uy + 5];
          label("xyz"[i], spot, axisColors[i], axisFont);
        }
      }
      const rows = run.data().slice(-history);
      if (show["Guiding centre"]) {
        if (r[25])
          line(
            rows.map((s) => p(...guide(s).toArray())),
            green,
            1.6,
            0.95,
            [5, 3],
          );
        if (!mirror) {
          const [x, y] = p(launch.x, launch.y, launch.z);
          dot([x, y], 4.5, green);
          dot([x, y], 2.8, "white");
          label("start", [x, y + 18], green);
        }
      }
      if (show.Trajectory) {
        const path = rows.map((s) => p(s[1], s[2], s[3]));
        ctx.lineJoin = "round";
        for (let i = 0; i < 20; i++) {
          const j = Math.floor((i * path.length) / 20);
          line(
            path.slice(j, Math.floor(((i + 1) * path.length) / 20) + 1),
            particle,
            2.15,
            0.2 + (0.8 * i) / 19,
          );
        }
      }
      const here = p(r[1], r[2], r[3]);
      // Arrows show direction only. All have the same length in space, so one
      // that points towards or away from the viewer looks short.
      function arrow(v: Vector3, t: string, color: string, from: Vector3) {
        if (!v.length()) return;
        const tip = v
          .clone()
          .normalize()
          .multiplyScalar(
            Math.min(96, 0.18 * Math.min(w, h)) / (scale * camera.zoom),
          )
          .add(from);
        const o = p(from.x, from.y, from.z),
          end = p(tip.x, tip.y, tip.z);
        const size = Math.hypot(end[0] - o[0], end[1] - o[1]);
        if (size < 10) {
          // End-on: a dot points at the viewer, a cross points away.
          const facing =
            v.dot(camera.position.clone().sub(controls.target)) > 0;
          dot(o, 8.5, "white");
          line(
            arr(24, (u) => [
              o[0] + 7 * Math.cos(tau * u),
              o[1] + 7 * Math.sin(tau * u),
            ]),
            color,
            2,
          );
          if (facing) dot(o, 2.3, color);
          else
            for (const k of [-1, 1])
              line(
                [
                  [o[0] - 5, o[1] - 5 * k],
                  [o[0] + 5, o[1] + 5 * k],
                ],
                color,
                2,
              );
          label(t, [o[0] + 17, o[1] + 19], color, vectorFont);
          return;
        }
        const [ux, uy] = [(end[0] - o[0]) / size, (end[1] - o[1]) / size];
        const neck: P = [end[0] - 9 * ux, end[1] - 9 * uy];
        line([o, end], "white", 6, 0.85);
        line([o, neck], color, 2.8);
        ctx.beginPath();
        ctx.moveTo(...end);
        for (const k of [-1, 1])
          ctx.lineTo(
            end[0] - 12 * ux - 5 * k * uy,
            end[1] - 12 * uy + 5 * k * ux,
          );
        ctx.fillStyle = color;
        ctx.fill();
        const away = t.length > 2 ? 24 : 14;
        label(t, [end[0] + away * ux, end[1] + 14 * uy + 6], color, vectorFont);
      }
      // In a drift scene the fields and the drift share the guiding centre.
      const steady = drift && r[25] ? smooth().at : focus,
        hub = steady;
      if (show["Magnetic field B"] && hasB) {
        arrow(new Vector3(r[22], r[23], r[24]), "B", blue, hub);
        if (c.scene === 3) arrow(new Vector3(c.g, 0, 0), "∇B", blue, hub);
      }
      if (show["Electric field E"])
        arrow(new Vector3(r[26], r[27], r[28]), "E", electric, hub);
      if (show["Force F"] && (c.scene === FORCE || c.scene === CUSTOM))
        arrow(new Vector3(c.fx, c.fy, c.fz), "F", force, hub);
      if (show["Guiding centre"] && r[25] && c.scene >= 2 && r[0] > period) {
        // Measured, from the displacement of the guiding centre across B.
        const steadily = drift && c.scene !== POLAR && c.scene !== COMPRESS;
        const moved = steadily
          ? steady.clone().sub(begin).setZ(0)
          : r[0] > 2 * period
            ? recentDrift()
            : new Vector3();
        if (c.scene === CURVED) moved.setX(0);
        if (moved.length() > (steadily ? 0.02 : 0.01) * r[12])
          arrow(moved, "drift", green, hub);
      }
      if (show["Velocity v"])
        arrow(new Vector3(r[4], r[5], r[6]), "v", velocity, focus);
      dot(here, 6, "white");
      dot(here, 5, particle);
      if (show["Corner axes"]) {
        const o: P = [48, h - 54];
        for (let i = 0; i < 3; i++) {
          const v = new Vector3()
            .setComponent(i, 1)
            .applyQuaternion(camera.quaternion.clone().invert());
          const color = axisColors[i];
          // An axis seen end-on collapses to the origin. Label it beside.
          const endOn = Math.hypot(v.x, v.y) < 0.1;
          if (!endOn) line([o, [o[0] + 26 * v.x, o[1] - 26 * v.y]], color, 1.4);
          label(
            "xyz"[i],
            endOn
              ? [o[0] - 11, o[1] + 12]
              : [o[0] + 36 * v.x, o[1] - 36 * v.y + 4],
            color,
            italic,
          );
        }
        dot(o, 2.5, ink);
      }
      const raw = 72 / (scale * camera.zoom),
        base = 10 ** Math.floor(Math.log10(raw)),
        length = [1, 2, 5].filter((n) => n * base <= raw).at(-1)! * base;
      const left = w - 24 - length * scale * camera.zoom;
      line(
        [
          [left, h - 26],
          [left, h - 20],
          [w - 24, h - 20],
          [w - 24, h - 26],
        ],
        ink,
      );
      label(unit(length, "m"), [(left + w - 24) / 2, h - 31]);
    },
  };
}
