import { ReactNode, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { MathText as M, Prose, scientific } from "./type";
import {
  Run,
  choices,
  names,
  inspect,
  preset,
  fmt,
  tau,
  unit,
  methods,
  ev,
  CURVED,
  FORCE,
  POLAR,
  COMPRESS,
  WAVE,
  ELECTRIC,
  CUSTOM,
} from "./model";
import {
  measure,
  prediction,
  turns,
  drifts,
  response,
  guidingCentre,
  inconsistencies,
} from "./analysis";
import { Plot } from "./plot";
import { Scenarios, fieldsOf, groups, scenarios } from "./scenarios";

const tex = String.raw;
// A number as TeX, to four significant figures.
const num = (x: number, d = 4) =>
  fmt(x, d)
    .replace(/^(-?\d{2})(\d{3})$/, tex`$1\,$2`)
    .replace(/e([+-]?\d+)/, (_, n) => tex`\times 10^{${Number(n)}}`);
// Table entries keep trailing zeros so that precision is visible.
const entry = (x: number, d: number) =>
  isFinite(x) && x && Math.abs(x) >= 1e-3 && Math.abs(x) < 1e4
    ? x.toPrecision(d)
    : isFinite(x) && x
      ? x.toExponential(d - 1)
      : fmt(x);
const ms = tex`\,\mathrm{m\,s^{-1}}`;

function Eq({ n, children }: { n: string; children: string }) {
  return <M display>{children + tex`\tag{${n}}`}</M>;
}
function P({ children }: { children: string }) {
  return (
    <p>
      <Prose>{children}</Prose>
    </p>
  );
}
function Sub({ n, children }: { n: string; children: string }) {
  return (
    <h3>
      <span>{n}</span>
      <Prose>{children}</Prose>
    </h3>
  );
}
function Figure({
  run,
  tab,
  n,
  children,
}: {
  run: Run;
  tab: number;
  n: number;
  children: string;
}) {
  return (
    <figure>
      <Plot run={run} tab={tab} />
      <figcaption className="caption">
        Figure {n}. <Prose>{children}</Prose>
      </figcaption>
    </figure>
  );
}

// Everything the derivations substitute, evaluated from the current run.
function values(run: Run) {
  const c = run.config,
    f = run.first,
    [mass, q, , , , B0] = run.p;
  const a = (c.r - 1) / c.l ** 2,
    slope = B0 * c.g * (1 - Math.tanh(2 * c.g * c.x) ** 2),
    pr = prediction(run);
  const bounce = Math.sqrt((2 * f[13] * B0 * a) / mass);
  const trapped = pr.reflection < pr.max;
  return {
    run,
    c,
    f,
    r: run.current,
    mass,
    q,
    B0,
    a,
    pr,
    slope,
    gradDrift: (mass * f[11] ** 2 * slope) / (2 * q * f[9] ** 2),
    bounce,
    trapped,
    turnZ: Math.sqrt(Math.max(0, (f[7] * ev) / (f[13] * B0) - 1) / a),
    angle: f[25] * f[16],
    gyrates: f[11] > 1e-10 * f[8],
    // Drive frequency, wavenumber and launch guiding centre.
    drive: c.w * f[25],
    k: tau / c.wave,
    centre: guidingCentre(run, f),
  };
}
type Values = ReturnType<typeof values>;

function Parameters({ v: { c, f, mass, q } }: { v: Values }) {
  const rows: [string, string, string, string][] = [
    ["Mass", "m", fmt(mass, 5), "kg"],
    ["Charge", "q", fmt(q, 5), "C"],
    ["Launch kinetic energy", "K_0", String(c.energy), "eV"],
    ["Launch pitch angle", tex`\alpha_0`, String(c.pitch), "°"],
    ["Launch gyrophase", tex`\phi_0`, String(c.phase), "°"],
  ];
  if (c.scene !== ELECTRIC && c.scene !== CUSTOM)
    rows.push([
      c.scene ? "Field strength" : "Central field",
      "B_0",
      String(c.b),
      "mT",
    ]);
  if (c.scene === 0)
    rows.push(
      ["Mirror ratio", tex`R_{\mathrm m}`, String(c.r), ""],
      ["Half-length", "L", String(c.l), "m"],
    );
  if (c.scene === CURVED)
    rows.push(["Curvature radius", tex`R_{\mathrm c}`, String(c.rc), "m"]);
  if (c.scene === POLAR || c.scene === WAVE)
    rows.push(["Electric amplitude", "E_0", String(c.ex), "V/m"]);
  if (c.scene === WAVE)
    rows.push(["Wavelength", tex`\lambda`, String(c.wave), "m"]);
  if (c.scene === COMPRESS)
    rows.push(["Peak over launch field", tex`B_1/B_0`, String(c.r), ""]);
  if (c.scene === POLAR || c.scene === COMPRESS)
    rows.push(["Drive rate", tex`\omega/\omega_{\mathrm c}`, String(c.w), ""]);
  if (c.scene === FORCE || c.scene === CUSTOM)
    rows.push([
      "Mechanical force",
      tex`(F_x,F_y,F_z)`,
      [c.fx, c.fy, c.fz].join(", "),
      "eV/m",
    ]);
  if (c.scene === 2 || c.scene === ELECTRIC)
    rows.push([
      "Electric field",
      tex`(E_x,E_y,E_z)`,
      [c.ex, c.ey, c.ez].join(", "),
      "V/m",
    ]);
  if (c.scene === 3) rows.push(["Gradient parameter", "g", String(c.g), "1/m"]);
  rows.push(
    ["Launch position", tex`\mathbf x_0`, [c.x, c.y, c.z].join(", "), "m"],
    ["Time step", "h", fmt(f[16], 4), "s"],
  );
  return (
    <div className="tabular">
      <p className="caption">
        Table 1. Launch parameters of the current simulation.
      </p>
      <div className="scroll">
        <table className="data">
          <thead>
            <tr>
              <th scope="col">Quantity</th>
              <th scope="col" className="left">
                Symbol
              </th>
              <th scope="col">Value</th>
              <th scope="col" className="left">
                Unit
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, s, value, u]) => (
              <tr key={name}>
                <td>{name}</td>
                <td className="left">
                  <M>{s}</M>
                </td>
                <td className="n">{scientific(value)}</td>
                <td className="left">{u}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Motion({ v }: { v: Values }) {
  const { c, f, mass } = v;
  const pushed =
    c.scene === FORCE || (c.scene === CUSTOM && (c.fx || c.fy || c.fz));
  return (
    <>
      <Sub n="1.1">Lorentz force</Sub>
      <P>{tex`A particle of mass $m$ and signed charge $q$ moves through prescribed fields $\mathbf E$ and $\mathbf B$${pushed ? tex` under a uniform mechanical force $\mathbf F$` : ""}. Its position and velocity obey`}</P>
      <Eq n="1.1">{tex`\frac{d\mathbf x}{dt}=\mathbf v,\qquad m\frac{d\mathbf v}{dt}=q\,(\mathbf E+\mathbf v\times\mathbf B)${pushed ? tex`+\mathbf F` : ""}.`}</Eq>
      <P>{tex`Take the scalar product of the second equation with $\mathbf v$. The magnetic term vanishes because $\mathbf v\cdot(\mathbf v\times\mathbf B)=0$, which leaves`}</P>
      <Eq n="1.2">{tex`\frac{dK}{dt}=${pushed ? tex`(q\mathbf E+\mathbf F)` : tex`q\,\mathbf E`}\cdot\mathbf v,\qquad K=\tfrac12mv^2.`}</Eq>
      <P>{`A magnetic field therefore turns the velocity without changing its magnitude. ${pushed ? "Only the other forces do work." : "Only the electric field does work."}`}</P>
      <Sub n="1.2">Launch conditions</Sub>
      <Parameters v={v} />
      <P>{tex`The launch energy fixes the speed. With $K_0=${num(f[7] * ev)}\,\mathrm J$,`}</P>
      <Eq n="1.3">{tex`v_0=\sqrt{\frac{2K_0}{m}}=\sqrt{\frac{2\,(${num(f[7] * ev)})}{${num(mass)}}}=${num(f[8])}${ms}.`}</Eq>
      {f[9] > 0 ? (
        <>
          <P>{tex`The pitch angle $\alpha$ is measured from the local field direction. At launch $\alpha_0=${c.pitch}^\circ$, so the velocity components along and across the field are`}</P>
          <Eq n="1.4">{tex`\begin{aligned}v_{\parallel,0}&=v_0\cos\alpha_0=${num(f[10])}${ms},\\ v_{\perp,0}&=v_0\sin\alpha_0=${num(f[11])}${ms}.\end{aligned}`}</Eq>
        </>
      ) : (
        <P>{tex`With $B=0$ there is no field direction. The launch is referred to the positive $z$ axis instead, and field-relative quantities are undefined.`}</P>
      )}
    </>
  );
}

function Mirror({ v }: { v: Values }) {
  const { c, f, a, pr, run } = v;
  const launch = Math.min(c.pitch, 180 - c.pitch);
  const oblique = isFinite(pr.reflection);
  return (
    <>
      <Sub n="2.1">Field geometry</Sub>
      <P>{tex`The axial field grows quadratically from its minimum $B_0$ at the midplane to $R_{\mathrm m}B_0$ at $z=\pm L$.`}</P>
      <Eq n="2.1">{tex`\begin{aligned}\mathbf B&=B_0\left(-axz,\;-ayz,\;1+az^2\right),\\ a&=\frac{R_{\mathrm m}-1}{L^2}=\frac{${c.r}-1}{(${c.l})^2}=${num(a)}\,\mathrm{m^{-2}}.\end{aligned}`}</Eq>
      <P>{tex`The transverse components are required by $\nabla\cdot\mathbf B=0$, since $-az-az+2az=0$. A field line satisfies $dr/dz=B_r/B_z=-arz/(1+az^2)$. Separating variables and integrating gives`}</P>
      <Eq n="2.2">{tex`r^2\,(1+az^2)=\mathrm{const}.`}</Eq>
      <P>
        Field lines converge where the field is strong, so that the flux through
        a bundle of lines is the same at every cross-section.
      </P>
      <Figure
        run={run}
        tab={10}
        n={1}
      >{tex`Axial field $B_z(z)$ on the mirror axis for the current $B_0$, $R_{\mathrm m}$ and $L$.`}</Figure>
      <Sub n="2.2">Magnetic moment and mirror force</Sub>
      <P>{tex`If $B$ changes little over one gyration, the magnetic moment is an adiabatic invariant.`}</P>
      <Eq n="2.3">{tex`\mu=\frac{mv_\perp^2}{2B}\simeq\mathrm{const}${f[13] > 0 ? tex`,\qquad\mu_0=${num(f[13])}\,\mathrm{J\,T^{-1}}` : ""}.`}</Eq>
      <P>{tex`The total energy $K_0$ is exactly conserved here because $\mathbf E=0$. Splitting it into transverse and parallel parts, with $K_\perp=\mu B$,`}</P>
      <Eq n="2.4">{tex`K_\parallel(s)=K_0-\mu B(s)\quad\Longrightarrow\quad m\frac{dv_\parallel}{dt}=-\mu\frac{dB}{ds},`}</Eq>
      <P>{tex`where $s$ is distance along the field line. The particle is pushed away from strong field, and $\mu B$ acts as a potential energy for the parallel motion.`}</P>
      <Sub n="2.3">Turning field and loss cone</Sub>
      <P>{tex`Reflection occurs where $K_\parallel=0$. Writing $\mu=K_0\sin^2\!\alpha_0/B_{\mathrm i}$ with launch field $B_{\mathrm i}=${num(f[9])}\,\mathrm T$,`}</P>
      {oblique ? (
        <Eq n="2.5">{tex`B_{\mathrm{turn}}=\frac{K_0}{\mu}=\frac{B_{\mathrm i}}{\sin^2\alpha_0}=\frac{${num(f[9])}}{\sin^2(${c.pitch}^\circ)}=${num(pr.reflection)}\,\mathrm T.`}</Eq>
      ) : (
        <>
          <Eq n="2.5">{tex`B_{\mathrm{turn}}=\frac{K_0}{\mu}=\frac{B_{\mathrm i}}{\sin^2\alpha_0}.`}</Eq>
          <P>
            This launch is aligned with the field, so no finite turning field
            exists.
          </P>
        </>
      )}
      <P>{tex`The strongest field on the launch line is $B_{\max}=${num(pr.max)}\,\mathrm T$ at the end planes. Particles with $B_{\mathrm{turn}}>B_{\max}$ are not reflected. The limiting pitch angle is`}</P>
      <Eq n="2.6">{tex`\alpha_{\mathrm c}=\arcsin\sqrt{\frac{B_{\mathrm i}}{B_{\max}}}=\arcsin\sqrt{\frac{${num(f[9])}}{${num(pr.max)}}}=${num(pr.crit)}^\circ.`}</Eq>
      <P>{tex`For a launch on the axis at the midplane this reduces to $\arcsin(1/\sqrt{R_{\mathrm m}})$. The launch pitch lies $${num(Math.abs(launch - pr.crit), 3)}^\circ$ ${launch < pr.crit ? "inside the loss cone, so adiabatic theory predicts escape" : "outside the loss cone, so adiabatic theory predicts reflection"}.`}</P>
      <Sub n="2.4">Bounce motion</Sub>
      <P>{tex`Near the axis $B\simeq B_0(1+az^2)$, and Eq. (2.4) becomes the equation of a harmonic oscillator.`}</P>
      <Eq n="2.7">{tex`\ddot z=-\omega_{\mathrm b}^2z,\qquad\omega_{\mathrm b}=\sqrt{\frac{2\mu B_0a}{m}}.`}</Eq>
      {oblique && v.trapped ? (
        <>
          <P>
            For this field the adiabatic bounce period does not depend on the
            bounce amplitude. Substituting the launch values,
          </P>
          <Eq n="2.8">{tex`\begin{aligned}T_{\mathrm b}&=\frac{2\pi}{\omega_{\mathrm b}}=\frac{2\pi}{${num(v.bounce)}\,\mathrm{rad\,s^{-1}}}=${num(tau / v.bounce)}\,\mathrm s,\\ |z_{\mathrm{turn}}|&=\sqrt{\frac1a\left(\frac{K_0}{\mu B_0}-1\right)}=${num(v.turnZ)}\,\mathrm m.\end{aligned}`}</Eq>
        </>
      ) : (
        <P>
          The present launch is predicted to leave the mirror before completing
          an oscillation.
        </P>
      )}
    </>
  );
}

function Uniform({ v }: { v: Values }) {
  const { c, f, q } = v;
  return (
    <>
      <Sub n="2.1">Separating the motion</Sub>
      <P>{tex`Let $\mathbf B=B_0\hat{\mathbf z}$ and define the signed rate $\Omega=qB_0/m$. The components of Eq. (1.1) are`}</P>
      <Eq n="2.1">{tex`\dot v_x=\Omega v_y,\qquad\dot v_y=-\Omega v_x,\qquad\dot v_z=0.`}</Eq>
      <P>
        The parallel velocity is constant. Differentiating the first equation
        and substituting the second gives simple harmonic motion.
      </P>
      <Eq n="2.2">{tex`\ddot v_x=-\Omega^2v_x.`}</Eq>
      {f[9] ? (
        <>
          <Sub n="2.2">Gyration</Sub>
          <P>{tex`For the launch convention used here, with gyrophase $\phi_0$ measured from $+x$, the solution is`}</P>
          <Eq n="2.3">{tex`v_x=v_\perp\cos(\phi_0-\Omega t),\qquad v_y=v_\perp\sin(\phi_0-\Omega t).`}</Eq>
          <P>{tex`Seen from positive $z$, positive charges rotate clockwise and negative charges counterclockwise. ${q > 0 ? "This particle rotates clockwise." : "This particle rotates counterclockwise."} The gyrofrequency is`}</P>
          <Eq n="2.4">{tex`\omega_{\mathrm c}=\frac{|q|B_0}{m}=${num(f[25])}\,\mathrm{rad\,s^{-1}},\qquad f_{\mathrm c}=\frac{\omega_{\mathrm c}}{2\pi}=${num(f[25] / tau)}\,\mathrm{Hz}.`}</Eq>
          <Sub n="2.3">Larmor radius</Sub>
          <P>
            Integrating the velocity once more gives a circle. Its radius
            balances the magnetic force against the centripetal acceleration.
          </P>
          <Eq n="2.5">{tex`|q|v_\perp B_0=\frac{mv_\perp^2}{\rho_{\mathrm L}}\quad\Longrightarrow\quad\rho_{\mathrm L}=\frac{v_{\perp,0}}{\omega_{\mathrm c}}=\frac{${num(f[11])}}{${num(f[25])}}=${num(f[12])}\,\mathrm m.`}</Eq>
          <P>{tex`Combined with the constant parallel velocity, the orbit is a helix that advances $2\pi v_\parallel/\omega_{\mathrm c}=${num((tau * f[10]) / f[25])}\,\mathrm m$ in each gyroperiod.`}</P>
        </>
      ) : (
        <P>{tex`Here $B_0=${c.b}$, so $\Omega=0$ and the particle moves in a straight line at constant velocity.`}</P>
      )}
    </>
  );
}

function Crossed({ v }: { v: Values }) {
  const { c, f, q } = v;
  const parallel = c.ez !== 0;
  return (
    <>
      <Sub n="2.1">Separating the drift</Sub>
      <P>{tex`Let $\mathbf B=B_0\hat{\mathbf z}$ with a uniform electric field. Write the transverse velocity as a constant drift plus a remainder, $\mathbf v_\perp=\mathbf v_{\mathrm D}+\mathbf u$. Equation (1.1) becomes`}</P>
      <Eq n="2.1">{tex`m\dot{\mathbf u}=q\,\mathbf u\times\mathbf B+q\,(\mathbf E_\perp+\mathbf v_{\mathrm D}\times\mathbf B).`}</Eq>
      <P>{tex`Choose $\mathbf v_{\mathrm D}$ so that the bracket vanishes. The remainder $\mathbf u$ then performs the simple gyration of a particle in a uniform magnetic field.`}</P>
      <Sub n="2.2">Drift velocity</Sub>
      <P>{tex`Take the cross product of $\mathbf E_\perp+\mathbf v_{\mathrm D}\times\mathbf B=0$ with $\mathbf B$. Because $\mathbf v_{\mathrm D}\perp\mathbf B$, the double product is $(\mathbf v_{\mathrm D}\times\mathbf B)\times\mathbf B=-B^2\mathbf v_{\mathrm D}$. Hence`}</P>
      <Eq n="2.2">{tex`\mathbf v_{\mathrm D}=\frac{\mathbf E\times\mathbf B}{B^2}=\frac{1}{B_0}\,(E_y,\,-E_x,\,0).`}</Eq>
      <P>Substituting the current fields,</P>
      <Eq n="2.3">{tex`v_{\mathrm Dx}=\frac{${c.ey}}{${num(f[9])}}=${num(c.ey / f[9])}${ms},\qquad v_{\mathrm Dy}=\frac{${-c.ex}}{${num(f[9])}}=${num(-c.ex / f[9])}${ms}.`}</Eq>
      <P>{tex`Neither $m$ nor $q$ appears. Every species drifts with the same velocity, so this drift alone carries no net current in a quasineutral plasma.`}</P>
      <Sub n="2.3">Energy and parallel motion</Sub>
      <P>{tex`The particle gains energy moving with the electric force and returns it on the other half of the orbit. After a whole gyration the net transverse work is zero, because $\mathbf v_{\mathrm D}\perp\mathbf E_\perp$.`}</P>
      <Eq n="2.4">{tex`\dot v_z=\frac{qE_z}{m}=${num((q * c.ez) / v.mass)}\,\mathrm{m\,s^{-2}}.`}</Eq>
      <P>
        {parallel
          ? "The parallel electric field accelerates the particle steadily along the magnetic field."
          : "With no parallel electric field the axial velocity is constant."}
      </P>
    </>
  );
}

function Gradient({ v }: { v: Values }) {
  const { c, f, slope, gradDrift, run } = v;
  return (
    <>
      <Sub n="2.1">Field profile</Sub>
      <P>{tex`The field points along $z$ and varies across $x$. The bounded profile keeps its magnitude positive everywhere.`}</P>
      <Eq n="2.1">{tex`B_z(x)=B_0\left[1+\tfrac12\tanh(2gx)\right],\qquad\frac{dB_z}{dx}=B_0\,g\,\mathrm{sech}^2(2gx).`}</Eq>
      <P>{tex`At the launch point $\partial_xB=${num(slope)}\,\mathrm{T\,m^{-1}}$.`}</P>
      <Sub n="2.2">Average force over a gyration</Sub>
      <P>{tex`Expand the field about the guiding centre, $B_z\simeq B+x'\,\partial_xB$, where $x'$ is the displacement of the particle. For unperturbed gyration at signed rate $\Omega=qB/m$,`}</P>
      <Eq n="2.2">{tex`x'=\frac{v_\perp}{\Omega}\sin\Omega t,\qquad v_y=-v_\perp\sin\Omega t.`}</Eq>
      <P>{tex`The force along $x$ is $qv_yB_z$. The term proportional to $B$ averages to zero. The gradient term does not, since $\langle\sin^2\Omega t\rangle=\tfrac12$.`}</P>
      <Eq n="2.3">{tex`\langle F_x\rangle=q\,\langle v_yx'\rangle\,\partial_xB=-\frac{mv_\perp^2}{2B}\,\partial_xB=-\mu\,\partial_xB.`}</Eq>
      <Sub n="2.3">Drift velocity</Sub>
      <P>{tex`A steady force $\mathbf F$ plays the role of $q\mathbf E$ and produces a drift $\mathbf F\times\mathbf B/(qB^2)$. With $\mathbf F=-\mu\nabla B$,`}</P>
      <Eq n="2.4">{tex`v_{\mathrm Dy}=\frac{mv_\perp^2}{2qB^2}\,\frac{\partial B}{\partial x}=${num(gradDrift)}${ms}.`}</Eq>
      <P>{tex`The drift reverses with the sign of $q$, so ions and electrons separate and carry a current. It also reverses with the sign of $g$, here $g=${c.g}\,\mathrm{m^{-1}}$.`}</P>
      {f[12] > 0 && (
        <P>{tex`The expansion requires $\rho_{\mathrm L}\,|\partial_xB|/B\ll1$. At launch this ratio is $${num((f[12] * Math.abs(slope)) / f[9], 3)}$.`}</P>
      )}
      <Figure
        run={run}
        tab={6}
        n={1}
      >{tex`Field strength sampled by the particle. Its oscillation shows how much $B$ varies across one orbit.`}</Figure>
    </>
  );
}

function Curved({ v }: { v: Values }) {
  const { c, f, mass, q } = v;
  const unit = mass / (q * f[9] * c.rc);
  return (
    <>
      <Sub n="2.1">A curved vacuum field</Sub>
      <P>{tex`The field lines are circles of radius $R$ about an axis parallel to $y$. A current along that axis gives a field that falls as $1/R$. The launch point lies on the circle of radius $R_{\mathrm c}=${c.rc}\,\mathrm m$, where the strength is $B_0$.`}</P>
      <Eq n="2.1">{tex`B(R)=\frac{B_0R_{\mathrm c}}{R},\qquad\nabla\cdot\mathbf B=0,\qquad\nabla\times\mathbf B=0.`}</Eq>
      <P>{tex`The second condition ties curvature to gradient. Without a current in the plasma region, a field that bends must also be stronger on the inner side, with $\nabla B=-B\,\hat{\mathbf R}/R$.`}</P>
      <Sub n="2.2">Centrifugal force</Sub>
      <P>{tex`A guiding centre that moves along the bent line at $v_\parallel$ feels, in the frame that turns with it, a centrifugal force`}</P>
      <Eq n="2.2">{tex`\mathbf F_\kappa=\frac{mv_\parallel^2}{R}\,\hat{\mathbf R}.`}</Eq>
      <P>{tex`Any force gives a drift $\mathbf F\times\mathbf B/(qB^2)$. The gradient supplies a second outward force $-\mu\nabla B=mv_\perp^2\hat{\mathbf R}/(2R)$. The two drifts point the same way and differ only in their velocity factors.`}</P>
      <Eq n="2.3">{tex`\begin{aligned}v_\kappa&=\frac{mv_\parallel^2}{qBR}=${num(unit * f[10] ** 2)}${ms},\\ v_{\nabla B}&=\frac{mv_\perp^2}{2qBR}=${num((unit * f[11] ** 2) / 2)}${ms}.\end{aligned}`}</Eq>
      <Sub n="2.3">Total drift</Sub>
      <P>{tex`At the launch point $\hat{\mathbf R}\times\hat{\mathbf b}=\hat{\mathbf x}\times\hat{\mathbf z}=-\hat{\mathbf y}$, so`}</P>
      <Eq n="2.4">{tex`v_{\mathrm Dy}=-\frac{m}{qB_0R_{\mathrm c}}\left(v_\parallel^2+\tfrac12v_\perp^2\right)=${num(-unit * (f[10] ** 2 + f[11] ** 2 / 2))}${ms}.`}</Eq>
      <P>{tex`The drift reverses with the sign of $q$. In a purely toroidal field ions move one way along the axis and electrons the other. The charge they leave behind creates a vertical $\mathbf E$, and the resulting $\mathbf E\times\mathbf B$ drift carries the whole plasma outward. This is why a torus needs twisted field lines to confine a plasma.`}</P>
    </>
  );
}

function Force({ v }: { v: Values }) {
  const { c, f, q, mass } = v;
  const size = Math.hypot(c.fx, c.fy, c.fz) * ev;
  return (
    <>
      <Sub n="2.1">Balancing a steady force</Sub>
      <P>{tex`Let $\mathbf B=B_0\hat{\mathbf z}$ and add a uniform force $\mathbf F$. Write $\mathbf v_\perp=\mathbf v_F+\mathbf u$ with constant $\mathbf v_F$. Equation (1.1) becomes`}</P>
      <Eq n="2.1">{tex`m\dot{\mathbf u}=q\,\mathbf u\times\mathbf B+(\mathbf F_\perp+q\,\mathbf v_F\times\mathbf B).`}</Eq>
      <P>{tex`Choosing $\mathbf v_F$ to cancel the bracket leaves pure gyration. The cross product of the bracket with $\mathbf B$ then gives`}</P>
      <Eq n="2.2">{tex`\mathbf v_F=\frac{\mathbf F\times\mathbf B}{qB^2}=\frac{1}{qB_0}\,(F_y,\,-F_x,\,0).`}</Eq>
      <Eq n="2.3">{tex`v_{Fx}=${num((c.fy * ev) / (q * f[9]))}${ms},\qquad v_{Fy}=${num((-c.fx * ev) / (q * f[9]))}${ms}.`}</Eq>
      <P>{tex`The particle moves at right angles to the push. An electric force $q\mathbf E$ cancels the charge and returns the $\mathbf E\times\mathbf B$ drift. Every other force leaves $q$ in the result, so ions and electrons drift in opposite directions and carry a current.`}</P>
      <Sub n="2.2">Gravity</Sub>
      <P>{tex`For $\mathbf F=m\mathbf g$ the drift is $m\mathbf g\times\mathbf B/(qB^2)$. On Earth this particle would drift at only`}</P>
      <Eq n="2.4">{tex`\frac{mg}{|q|B_0}=\frac{(${num(mass)})(9.81)}{(${num(Math.abs(q))})(${num(f[9])})}=${num((mass * 9.81) / (Math.abs(q) * f[9]), 3)}${ms}.`}</Eq>
      <P>{tex`Gravity is negligible here. The force in this scenario is $${num(size / (mass * 9.81), 3)}$ times the weight of the particle, chosen so that the drift can be seen. The same formula describes the gradient and centrifugal forces of the other scenarios.`}</P>
    </>
  );
}

function Polarization({ v }: { v: Values }) {
  const { c, f, mass, q, drive } = v;
  return (
    <>
      <Sub n="2.1">A field that changes in time</Sub>
      <P>{tex`Let $\mathbf B=B_0\hat{\mathbf z}$ be constant and $\mathbf E=E_0\sin(\omega t)\,\hat{\mathbf x}$ with $\omega\ll\omega_{\mathrm c}$. Here $\omega=${num(drive)}\,\mathrm{rad\,s^{-1}}$. The particle follows the slowly changing drift`}</P>
      <Eq n="2.1">{tex`\mathbf v_E=\frac{\mathbf E(t)\times\mathbf B}{B^2}=-\frac{E_0}{B_0}\sin(\omega t)\,\hat{\mathbf y}.`}</Eq>
      <Sub n="2.2">Inertia of the drift</Sub>
      <P>{tex`The drift velocity is itself changing, so some force must accelerate the guiding centre. In the frame that moves with $\mathbf v_E$ this appears as the inertial force $-m\,\dot{\mathbf v}_E$. Inserting it in $\mathbf F\times\mathbf B/(qB^2)$ gives the polarization drift.`}</P>
      <Eq n="2.2">{tex`\mathbf v_{\mathrm p}=\frac{m}{qB^2}\,\frac{d\mathbf E_\perp}{dt}=\frac{mE_0\,\omega}{qB_0^2}\cos(\omega t)\,\hat{\mathbf x}.`}</Eq>
      <P>{tex`It points along $\mathbf E$ rather than across it, and it is proportional to $m/q$. Ions therefore carry almost all of the polarization current.`}</P>
      <Sub n="2.3">Path of the guiding centre</Sub>
      <P>{tex`Integrating both drifts gives an ellipse. Its half-widths are`}</P>
      <Eq n="2.3">{tex`\begin{aligned}X&=\frac{m|E_0|}{|q|B_0^2}=${num((mass * Math.abs(c.ex)) / (Math.abs(q) * f[9] ** 2))}\,\mathrm m,\\ Y&=\frac{|E_0|}{\omega B_0}=${num(Math.abs(c.ex) / (drive * f[9]))}\,\mathrm m.\end{aligned}`}</Eq>
      <P>{tex`Their ratio is $X/Y=\omega/\omega_{\mathrm c}=${c.w}$, the small parameter of the theory. The exact linear response multiplies both by $1/(1-\omega^2/\omega_{\mathrm c}^2)=${num(1 / (1 - c.w ** 2))}$, which grows without bound at the cyclotron resonance.`}</P>
    </>
  );
}

function Compression({ v }: { v: Values }) {
  const { c, f, drive, r } = v;
  return (
    <>
      <Sub n="2.1">The induced electric field</Sub>
      <P>{tex`The field stays uniform in space while its strength rises and falls smoothly between $B_0$ and $B_1=${c.r}\,B_0$.`}</P>
      <Eq n="2.1">{tex`B_z(t)=B_0\left[1+\tfrac12\left(\frac{B_1}{B_0}-1\right)(1-\cos\omega t)\right],\qquad\omega=${num(drive)}\,\mathrm{rad\,s^{-1}}.`}</Eq>
      <P>{tex`A magnetic field does no work, yet the particle gains energy. Faraday's law $\nabla\times\mathbf E=-\partial\mathbf B/\partial t$ requires an electric field that circles the axis of symmetry.`}</P>
      <Eq n="2.2">{tex`\mathbf E=\frac{\dot B_z}{2}\,(y,\,-x,\,0).`}</Eq>
      <Sub n="2.2">Work over one gyration</Sub>
      <P>{tex`Integrate $q\mathbf E\cdot d\mathbf l$ around one orbit. By Stokes's theorem the result depends only on the flux through it, and $\omega\ll\omega_{\mathrm c}$ lets $\dot B$ be treated as constant meanwhile.`}</P>
      <Eq n="2.3">{tex`\delta K_\perp=|q|\,\pi\rho_{\mathrm L}^2\,\dot B=\frac{mv_\perp^2}{2B}\,\frac{2\pi}{\omega_{\mathrm c}}\,\dot B=\mu\,\delta B.`}</Eq>
      <P>{tex`Since $K_\perp=\mu B$, this means $\delta\mu=0$. The magnetic moment is conserved and the perpendicular energy follows the field.`}</P>
      <Eq n="2.4">{tex`\frac{K_\perp(t)}{K_{\perp,0}}=\frac{B(t)}{B_0}=${num(r[9] / f[9])}\ \text{now}.`}</Eq>
      <Sub n="2.3">Motion of the guiding centre</Sub>
      <P>{tex`The induced field also gives an $\mathbf E\times\mathbf B$ drift, directed inward while $B$ rises.`}</P>
      <Eq n="2.5">{tex`\dot r=-\frac{\dot B}{2B}\,r\quad\Longrightarrow\quad r^2B=\mathrm{const}.`}</Eq>
      <P>{tex`The flux inside the guiding-centre circle is constant, so the particle moves as if tied to its field line. Compression is reversible as long as it is slow. Raise $\omega/\omega_{\mathrm c}$ to see $\mu$ change.`}</P>
      <Figure
        run={v.run}
        tab={5}
        n={1}
      >{tex`Magnetic moment over the recorded history. Its small ripple comes from the drift and from the finite drive rate.`}</Figure>
    </>
  );
}

// Bessel function J0 from its integral over one gyration.
const bessel = (z: number) => {
  let s = 0;
  for (let i = 0; i < 400; i++) s += Math.cos(z * Math.sin((tau * i) / 400));
  return s / 400;
};
function averaged(v: Values) {
  const { c, f, k, centre, q, mass } = v;
  const local = (-c.ex * Math.cos(k * centre[0])) / f[9];
  // Gyration speed in the frame of the local drift.
  const spin = Math.hypot(f[4], f[5] - (-c.ex * Math.cos(k * c.x)) / f[9]);
  const z = (k * spin * mass) / (Math.abs(q) * f[9]);
  return {
    local,
    z,
    second: local * (1 - (z * z) / 4),
    full: local * bessel(z),
  };
}
function NonUniform({ v }: { v: Values }) {
  const { c, k } = v,
    { local, z, second, full } = averaged(v);
  return (
    <>
      <Sub n="2.1">Averaging the electric field</Sub>
      <P>{tex`Let $\mathbf B=B_0\hat{\mathbf z}$ and $\mathbf E=E_0\cos(kx)\,\hat{\mathbf x}$ with $k=2\pi/\lambda=${num(k)}\,\mathrm{m^{-1}}$. This field has no curl, so it is electrostatic. A particle with a large orbit passes through different values of $\mathbf E$ during each turn.`}</P>
      <P>{tex`The mean force along $x$ must vanish, which requires $\langle v_y\rangle=-\langle E_x\rangle/B_0$. To lowest order in $E_0$ the average runs over the undisturbed circle $x=x_{\mathrm c}+\rho\sin\theta$.`}</P>
      <Eq n="2.1">{tex`\langle E_x\rangle=E_0\cos(kx_{\mathrm c})\,\frac{1}{2\pi}\int_0^{2\pi}\cos(k\rho\sin\theta)\,d\theta=E_0\cos(kx_{\mathrm c})\,J_0(k\rho).`}</Eq>
      <Sub n="2.2">Finite Larmor radius correction</Sub>
      <P>{tex`For small orbits $J_0(k\rho)\simeq1-k^2\rho^2/4$. The factor $-k^2$ is what $\nabla^2$ does to $\cos kx$, so the same result holds for any smooth field.`}</P>
      <Eq n="2.2">{tex`\mathbf v_E=\left(1+\tfrac14\rho^2\nabla^2\right)\frac{\mathbf E\times\mathbf B}{B^2}.`}</Eq>
      <P>{tex`Here $k\rho=${num(z)}$. The local field alone would give $${num(local)}${ms}$. The two averages are`}</P>
      <Eq n="2.3">{tex`\begin{aligned}\text{second order:}\quad&${num(second)}${ms},\\ \text{Bessel function:}\quad&${num(full)}${ms}.\end{aligned}`}</Eq>
      <P>{tex`The correction depends on $\rho$, so ions and electrons drift at different speeds even in the same $\mathbf E$. Shorten $\lambda$ to see the drift fall to zero near $k\rho=2.405$ and then reverse. The present value is ${z > 1 ? "too large for the second-order formula to be accurate" : "small enough for the second-order formula to be useful"}.`}</P>
      <P>
        {c.ex
          ? "The comparison below tests both."
          : "With no electric field there is no drift to average."}
      </P>
    </>
  );
}

function ElectricOnly({ v }: { v: Values }) {
  const { c, f, q, mass } = v;
  const E = Math.hypot(c.ex, c.ey, c.ez);
  const along = E ? (f[4] * c.ex + f[5] * c.ey + f[6] * c.ez) / E : 0,
    a = (q * E) / mass;
  return (
    <>
      <Sub n="2.1">Constant acceleration</Sub>
      <P>{tex`With $\mathbf B=0$ the force is the same everywhere and at every velocity.`}</P>
      <Eq n="2.1">{tex`\mathbf a=\frac{q\mathbf E}{m},\qquad|\mathbf a|=${num(Math.abs(a))}\,\mathrm{m\,s^{-2}}.`}</Eq>
      <P>The motion is that of a projectile. Integrating twice,</P>
      <Eq n="2.2">{tex`\mathbf v=\mathbf v_0+\mathbf at,\qquad\mathbf x=\mathbf x_0+\mathbf v_0t+\tfrac12\mathbf at^2.`}</Eq>
      <P>{tex`The velocity across $\mathbf E$ never changes, so the path is a parabola. ${along * a < 0 ? tex`The particle starts against the force and turns back after $t=${num(-along / a)}\,\mathrm s$, at a distance $${num((along * along) / (2 * Math.abs(a)))}\,\mathrm m$ along $\mathbf E$.` : "The particle never turns back along the field."}`}</P>
      <Sub n="2.2">Energy</Sub>
      <P>{tex`The field is the gradient of a potential, $\mathbf E=-\nabla\varphi$, and the total energy is conserved.`}</P>
      <Eq n="2.3">{tex`K+q\varphi=\mathrm{const}\quad\Longrightarrow\quad K=K_0+q\,\mathbf E\cdot(\mathbf x-\mathbf x_0).`}</Eq>
      <P>{tex`Nothing limits the gain. A magnetic field changes this completely. Compare with the crossed-field scenario, where the same $\mathbf E$ gives no lasting energy gain, only a drift.`}</P>
    </>
  );
}

function CustomFields({ v }: { v: Values }) {
  const { c, f, run } = v;
  const sum = (from: number) =>
    ["x", "y", "z"]
      .map((axis, i) => [inspect(c.f[from + i])[1], axis])
      .filter(([s]) => s !== "0")
      .map(([s, axis]) => tex`\left(${s}\right)\hat{\mathbf ${axis}}`)
      .join(tex`\\&\;\;+`) || "0";
  const faults = inconsistencies(run);
  const d = f[25] ? drifts(run, f) : null;
  const size = (a: number[]) => {
    const n = Math.hypot(...a);
    return n > 1e-7 * f[8] ? num(n) : "0";
  };
  return (
    <>
      <Sub n="2.1">The prescribed fields</Sub>
      <P>{tex`Positions are in metres, $t$ is in microseconds and $r=\sqrt{x^2+y^2}$.`}</P>
      <Eq n="2.1">{tex`\begin{aligned}\mathbf E\;[\mathrm{V/m}]=\;&${sum(0)}\end{aligned}`}</Eq>
      <Eq n="2.2">{tex`\begin{aligned}\mathbf B\;[\mathrm{mT}]=\;&${sum(3)}\end{aligned}`}</Eq>
      <Sub n="2.2">Can these fields exist?</Sub>
      <P>{tex`The solver accepts any formula, but real fields obey $\nabla\cdot\mathbf B=0$ and $\nabla\times\mathbf E=-\partial\mathbf B/\partial t$. Both are tested by differences at twelve points and times around the launch. ${faults.length ? "The result is " + faults.join(", and ") + ". The orbit is still a correct solution of Eq. (1.1), but not of a physical situation." : "No violation was found. The charges and currents that would sustain the fields are not checked."}`}</P>
      <Sub n="2.3">Guiding-centre drifts</Sub>
      <P>{tex`If the fields change little across an orbit and during a gyration, the leading drifts add. With $\boldsymbol\kappa=(\hat{\mathbf b}\cdot\nabla)\hat{\mathbf b}$,`}</P>
      <Eq n="2.3">{tex`\begin{aligned}\mathbf v_{\mathrm D}=\;&\frac{(\mathbf E+\mathbf F/q)\times\mathbf B}{B^2}+\frac{\mu}{qB^2}\,\mathbf B\times\nabla B\\&+\frac{mv_\parallel^2}{qB^2}\,\mathbf B\times\boldsymbol\kappa+\frac{m}{qB^2}\,\frac{\partial\mathbf E_\perp}{\partial t}.\end{aligned}`}</Eq>
      {d ? (
        <>
          <P>Evaluated at the launch guiding centre, the magnitudes are</P>
          <Eq n="2.4">{tex`\begin{aligned}v_E&=${size(d.electric)}, & v_F&=${size(d.force)}, & v_{\nabla B}&=${size(d.gradient)},\\ v_\kappa&=${size(d.curvature)}, & v_{\mathrm p}&=${size(d.polarization)} & &\mathrm{(m\,s^{-1})}.\end{aligned}`}</Eq>
        </>
      ) : (
        <P>
          There is no magnetic field at the launch point, so a guiding centre is
          not defined there.
        </P>
      )}
      <P>{tex`The list is not complete. It omits the finite Larmor radius correction, drifts caused by a moving $\mathbf E\times\mathbf B$ frame or a changing field direction, and any resonance with the gyration. A disagreement below is often the interesting part.`}</P>
    </>
  );
}

function Integration({ v }: { v: Values }) {
  const { c, f, angle } = v;
  return (
    <>
      <P>{tex`The simulation advances Eq. (1.1) with a fixed step $h=${num(f[16])}\,\mathrm s$, ${c.dt ? "set manually" : "chosen automatically at launch"}.${angle ? tex` One step turns the velocity through $\omega_{\mathrm c}h=${num(angle, 3)}\,\mathrm{rad}$, or about ${fmt(tau / angle, 3)} steps per gyroperiod at the launch field.` : ""}`}</P>
      {c.method === 0 ? (
        <>
          <P>{tex`The Boris scheme moves the particle half a step to $\mathbf x^*$, updates the velocity with the fields at that place and time, and completes the step with the new velocity. With $k=qh/2m$,`}</P>
          <Eq n="3.1">{tex`\begin{aligned}\mathbf v^-&=\mathbf v_n+k\mathbf E, & \mathbf t&=k\,\mathbf B(\mathbf x^*),\\ \mathbf v'&=\mathbf v^-+\mathbf v^-\times\mathbf t, & \mathbf s&=\frac{2\mathbf t}{1+t^2},\\ \mathbf v_{n+1}&=\mathbf v^-+\mathbf v'\times\mathbf s+k\mathbf E.\end{aligned}`}</Eq>
          <P>{tex`The magnetic part is an exact rotation, so it preserves speed to rounding error. The rotation angle is slightly too small [4], which produces a second-order phase lag.`}</P>
          <Eq n="3.2">{tex`2\arctan\frac{\omega_{\mathrm c}h}{2}\simeq\omega_{\mathrm c}h\left[1-\frac{(\omega_{\mathrm c}h)^2}{12}\right]${angle ? tex`,\qquad\frac{(\omega_{\mathrm c}h)^2}{12}=${num(angle ** 2 / 12, 3)}` : ""}.`}</Eq>
        </>
      ) : c.method === 1 ? (
        <>
          <P>Forward Euler evaluates both derivatives at the old state.</P>
          <Eq n="3.1">{tex`\mathbf x_{n+1}=\mathbf x_n+h\mathbf v_n,\qquad\mathbf v_{n+1}=\mathbf v_n+\frac{qh}{m}(\mathbf E+\mathbf v_n\times\mathbf B).`}</Eq>
          <P>{tex`The magnetic increment is perpendicular to $\mathbf v_n$, so each step lengthens the transverse velocity. In a uniform magnetic field the transverse energy grows without limit.`}</P>
          <Eq n="3.2">{tex`\frac{K_{\perp,n+1}}{K_{\perp,n}}=1+(\omega_{\mathrm c}h)^2${angle ? tex`=1+${num(angle ** 2, 3)}` : ""}.`}</Eq>
        </>
      ) : (
        <>
          <P>
            The classical fourth-order Runge–Kutta scheme combines four
            evaluations of the fields and velocity in each step.
          </P>
          <Eq n="3.1">{tex`\mathbf y_{n+1}=\mathbf y_n+\frac h6\left(\mathbf k_1+2\mathbf k_2+2\mathbf k_3+\mathbf k_4\right),\qquad\mathbf y=(\mathbf x,\mathbf v).`}</Eq>
          <P>{tex`Its global error is of order $h^4$ for smooth fields. It does not conserve energy exactly, and pure gyration is stable only for`}</P>
          <Eq n="3.2">{tex`\omega_{\mathrm c}h\le\sqrt8${angle ? tex`,\qquad\omega_{\mathrm c}h=${num(angle, 3)}\text{ here}` : ""}.`}</Eq>
        </>
      )}
    </>
  );
}

function Comparison({ v }: { v: Values }) {
  const { run, c, f, r, pr, gyrates, q, mass } = v,
    a = measure(run);
  const general = c.scene >= CURVED,
    whole = general && f[25] ? turns(run, c.scene === CUSTOM) : null,
    mean = whole?.velocity ?? [NaN, NaN, NaN];
  const vD = tex`v_{\mathrm Dy}`;
  const wave = averaged(v),
    swing = c.scene === POLAR ? response(run, v.drive) : null;
  const local =
      c.scene === CUSTOM && whole ? drifts(run, whole.middle) : undefined,
    expected = local?.total.map((d, i) => d + local.along[i]);
  // Along the electric force, for the case without a magnetic field.
  const E = Math.hypot(c.ex, c.ey, c.ez) || 1;
  const onE = (s: Float64Array, i: number) =>
    (s[i] * c.ex + s[i + 1] * c.ey + s[i + 2] * c.ez) / E;
  const fall = onE(f, 4) * r[0] + ((q * E) / mass) * (r[0] ** 2 / 2);
  const rows: [string, string, string, number, number][] = [
    [
      [
        "Turning field",
        tex`B_{\mathrm{turn}}`,
        "T",
        v.trapped ? pr.reflection : NaN,
        r[20],
      ],
      [
        "Bounce period",
        tex`T_{\mathrm b}`,
        "s",
        v.trapped ? tau / v.bounce : NaN,
        r[19],
      ],
      ["Magnetic moment", tex`\mu`, "J/T", f[13], r[13]],
    ],
    [
      [
        "Gyrofrequency",
        tex`f_{\mathrm c}`,
        "Hz",
        f[25] / tau,
        gyrates ? a.frequency : NaN,
      ],
      [
        "Larmor radius",
        tex`\rho_{\mathrm L}`,
        "m",
        f[12],
        gyrates ? a.radius : NaN,
      ],
      ["Kinetic energy", "K", "eV", f[7], r[7]],
    ],
    [
      ["Drift along x", tex`v_{\mathrm Dx}`, "m/s", c.ey / f[9], a.dx],
      ["Drift along y", tex`v_{\mathrm Dy}`, "m/s", -c.ex / f[9], a.dy],
    ],
    [["Drift along y", tex`v_{\mathrm Dy}`, "m/s", v.gradDrift, a.dy]],
    [
      [
        "Drift along y",
        vD,
        "m/s",
        (-mass * (f[10] ** 2 + f[11] ** 2 / 2)) / (q * f[9] * c.rc),
        mean[1],
      ],
      [
        "Moment averaged over a turn, first against latest",
        tex`\langle\mu\rangle`,
        "J/T",
        whole?.moments[0] ?? NaN,
        whole?.moments[1] ?? NaN,
      ],
    ],
    [
      ["Drift along y", tex`v_{Fy}`, "m/s", (-c.fx * ev) / (q * f[9]), mean[1]],
      ["Drift along x", tex`v_{Fx}`, "m/s", (c.fy * ev) / (q * f[9]), mean[0]],
    ],
    [
      [
        "Half-width along x",
        "X",
        "m",
        (mass * Math.abs(c.ex)) / (Math.abs(q) * f[9] ** 2),
        swing?.[0] ?? NaN,
      ],
      [
        "Half-width along y",
        "Y",
        "m",
        Math.abs(c.ex) / (v.drive * f[9]),
        swing?.[1] ?? NaN,
      ],
    ],
    [
      [
        "Moment averaged over a turn, first against latest",
        tex`\langle\mu\rangle`,
        "J/T",
        whole?.moments[0] ?? NaN,
        whole?.moments[1] ?? NaN,
      ],
      [
        "Distance of the guiding centre from the axis",
        tex`r_{\mathrm c}`,
        "m",
        Math.hypot(v.centre[0], v.centre[1]) * Math.sqrt(f[9] / r[9]),
        Math.hypot(...guidingCentre(run, r).slice(0, 2)),
      ],
    ],
    [
      [
        "Drift with the Bessel average",
        tex`v_{J_0}`,
        "m/s",
        wave.full,
        mean[1],
      ],
      ["Drift to second order", tex`v_{(2)}`, "m/s", wave.second, mean[1]],
      ["Drift in the local field", tex`v_{(0)}`, "m/s", wave.local, mean[1]],
    ],
    [
      ["Displacement along E", tex`s_E`, "m", fall, onE(r, 1) - onE(f, 1)],
      [
        "Velocity along E",
        tex`v_E`,
        "m/s",
        onE(f, 4) + ((q * E) / mass) * r[0],
        onE(r, 4),
      ],
      ["Kinetic energy", "K", "eV", f[7] + ((q * E) / ev) * fall, r[7]],
    ],
    ["x", "y", "z"].map((axis, i) => [
      "Mean velocity along " + axis,
      tex`\bar v_${axis}`,
      "m/s",
      expected?.[i] ?? NaN,
      mean[i],
    ]),
  ][c.scene] as [string, string, string, number, number][];
  const turning =
    "The mean velocity is the displacement over a whole number of gyrations divided by the elapsed time. Gyrations are counted from the direction of the transverse velocity, without using a predicted frequency.";
  return (
    <>
      <P>
        {
          [
            tex`The turning field is interpolated between the two steps on either side of the first reversal of $v_\parallel$. The bounce period is the time between reversals in the same direction. The measured moment is its value now, compared with its value at launch.`,
            "The frequency is found from the times at which one velocity component returns to its launch value in the same direction. The radius is half the largest transverse distance from the launch point. Neither uses the predicted frequency.",
            "The mean velocity is the displacement over a whole number of gyrations divided by the elapsed time. Gyrations are counted from one velocity component returning to its launch value in the same direction.",
            "The mean velocity is the displacement over a whole number of gyrations divided by the elapsed time. Gyrations are counted from one velocity component returning to its launch value in the same direction.",
            turning +
              tex` For the moment, the first column is its average over the first recorded gyration and the second over the latest. The value at a single instant ripples by a relative amount of order $\rho_{\mathrm L}/R_{\mathrm c}$.`,
            turning,
            tex`The half-widths are the amplitudes of $x$ and $y$ at the drive frequency, from a least-squares fit that also contains a constant and the measured gyration. They need about one full drive period. The leading-order theory should fall short by the factor given above.`,
            tex`Conservation of the moment is tested by its average over the first recorded gyration against that over the latest. It uses the velocity in the frame of the drift, whereas the diagnostics use the laboratory velocity. The guiding centre is located from the instantaneous position and velocity.`,
            turning,
            "Both columns refer to the present moment. The theory is exact here, so the difference is numerical error alone.",
            tex`The mean velocity covers only the latest whole gyration. The theory adds the drifts of Eq. (2.3) to the motion along $\mathbf B$, both evaluated at the guiding centre halfway through that gyration.`,
          ][c.scene]
        }
      </P>
      <div className="tabular">
        <p className="caption">
          Table 2. Theory against simulation at{" "}
          <M>{tex`t=${num(r[0])}\,\mathrm s`}</M>.
        </p>
        <div className="scroll">
          <table className="data comparison">
            <thead>
              <tr>
                <th scope="col">Quantity</th>
                <th scope="col">Theory</th>
                <th scope="col">Simulation</th>
                <th scope="col">Difference</th>
                <th scope="col">Relative (%)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, symbol, u, x, y]) => {
                // A relative error has no meaning against a zero prediction.
                const relative = x ? 100 * Math.abs((y - x) / x) : NaN;
                return (
                  <tr key={symbol}>
                    <td title={name}>
                      <M>{symbol}</M> ({u})
                    </td>
                    <td className="n">{scientific(entry(x, 4))}</td>
                    <td className="n">{scientific(entry(y, 4))}</td>
                    <td className="n">
                      {scientific(entry(Math.abs(y - x), 2))}
                    </td>
                    <td className="n" data-value={String(relative)}>
                      {scientific(entry(relative, 2))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="footnote">
          A dash marks a quantity that is undefined, or not yet measured in the
          recorded history. Relative differences are taken against theory.
        </p>
      </div>
      <Figure
        run={run}
        tab={c.scene ? 1 : 0}
        n={[0, 3, COMPRESS].includes(c.scene) ? 2 : 1}
      >
        {[
          tex`Exchange between parallel and perpendicular energy in the recorded history. Reflections occur where $K_\parallel=0$.`,
          "Recorded position. The transverse components oscillate at the gyrofrequency.",
          "Recorded position. The drift appears as a steady trend beneath the gyration.",
          tex`Recorded position. The drift appears as a slow trend in $y$ beneath the gyration.`,
        ][c.scene] ?? "Recorded position of the particle."}
      </Figure>
    </>
  );
}

function Limits({ v }: { v: Values }) {
  const { c, f } = v;
  const ratio =
    c.scene === 0
      ? tex`The ordering parameter $\rho_{\mathrm L}\sqrt a$ is $${num(f[12] * Math.sqrt(v.a), 3)}$ at launch. Adiabatic results improve as it decreases.`
      : "";
  const assumptions = [
    "One classical point particle. There are no collisions, radiation, collective fields or material walls.",
    "Fields prescribed in advance. The particle does not alter them.",
    tex`Nonrelativistic dynamics. Here $v_0/c=${num(f[8] / 299792458, 3)}$, and a run stops if the speed reaches $0.1c$.`,
    ...[
      [
        tex`Slow variation of $B$ over one gyration, which makes $\mu$ an adiabatic invariant. ${ratio}`,
      ],
      [],
      [],
      [tex`Small fractional change of $B$ across the whole orbit.`],
      [
        tex`A small orbit compared with the curvature radius. Here $\rho_{\mathrm L}/R_{\mathrm c}=${num(f[12] / c.rc, 3)}$.`,
      ],
      ["A force that is uniform, constant and independent of velocity."],
      [tex`A slow drive, $\omega/\omega_{\mathrm c}=${c.w}\ll1$.`],
      [tex`A slow drive, $\omega/\omega_{\mathrm c}=${c.w}\ll1$.`],
      [
        tex`A weak electric field, so that the orbit stays nearly circular and its centre does not move along $x$.`,
      ],
      [],
      [
        "Formulas are evaluated exactly as written. Nothing smooths a jump or a singularity.",
      ],
    ][c.scene],
  ];
  const limits = [
    ...[
      [
        "The mirror is an idealized field that requires a distributed azimuthal current. It is not the vacuum field of a pair of coils.",
        "Crossing either end plane counts as escape. A long residence does not prove permanent trapping.",
        "The predictions follow the field line through the launch point, while the guiding centre may lie on a neighbouring line.",
      ],
      [
        "The measured radius assumes a resolved circle. It loses its meaning if the orbit grows, as it does with forward Euler.",
      ],
      [
        tex`Transverse speed is measured in the laboratory frame and includes the drift. The displayed $\mu$ and $\rho_{\mathrm L}$ therefore oscillate and are not invariants here.`,
      ],
      [
        "The prediction uses the gradient at the launch point. A small local gradient can still hide rapid variation nearby.",
        "A distributed current is needed to support this field.",
      ],
      [
        "The field is singular on the axis of curvature. A particle that reaches it would not be resolved.",
        "No electric field builds up from the charge separation described above.",
      ],
      [
        "The force has no physical source here. Read it as a stand-in for gravity or inertia.",
      ],
      [
        "A uniform, changing electric field needs a displacement or plasma current. Its small magnetic field is ignored.",
      ],
      [
        "The field is uniform in space at every instant, which needs a long coil and neglects the delay of light.",
        tex`The displayed instantaneous $\mu$ includes the drift velocity, so it ripples.`,
      ],
      [
        tex`The average uses the launch orbit. Higher powers of $E_0$ are neglected.`,
      ],
      [
        "The fixed time step suits the launch energy. A very long run gains enough speed to reach the cutoff.",
      ],
      [
        "The automatic time step comes from short trial runs. A field that becomes strong or fast later needs a smaller manual step.",
        "The field checks sample a few points and can miss a local violation.",
      ],
    ][c.scene],
    "Disagreement mixes integration error with the error of the approximation. Halve the time step to tell them apart.",
    "A steady energy trace does not establish phase accuracy.",
  ];
  return (
    <>
      <Sub n="5.1">Assumptions</Sub>
      <ul>
        {assumptions.map((s) => (
          <li key={s}>
            <Prose>{s}</Prose>
          </li>
        ))}
      </ul>
      <Sub n="5.2">Limitations</Sub>
      <ul>
        {limits.map((s) => (
          <li key={s}>
            <Prose>{s}</Prose>
          </li>
        ))}
      </ul>
    </>
  );
}

const farside = "https://farside.ph.utexas.edu/teaching/plasma/";
function References() {
  const fitzpatrick = [
    ["Motion in Uniform Fields", "Plasma/node15.html"],
    ["Magnetic Drifts", "Plasmahtml/node19.html"],
    ["Magnetic Mirrors", "Plasmahtml/node23.html"],
  ];
  return (
    <ol className="references">
      {fitzpatrick.map(([title, path], i) => (
        <li key={path}>
          <span>[{i + 1}]</span>
          <span>
            R. Fitzpatrick, <a href={farside + path}>{title}</a>, plasma physics
            lecture notes, University of Texas at Austin.
          </span>
        </li>
      ))}
      <li>
        <span>[4]</span>
        <span>
          S. Zenitani and T. Umeda,{" "}
          <a href="https://arxiv.org/abs/1809.04378">
            On the Boris solver in particle-in-cell simulation
          </a>
          , <i>Physics of Plasmas</i> 25 (2018).
        </span>
      </li>
      <li>
        <span>[5]</span>
        <span>
          F. F. Chen,{" "}
          <a href="https://link.springer.com/chapter/10.1007/978-3-319-22309-4_2">
            Single-Particle Motions
          </a>
          , chapter 2 of{" "}
          <i>Introduction to Plasma Physics and Controlled Fusion</i>, 3rd ed.,
          Springer (2016).
        </span>
      </li>
    </ol>
  );
}

// What the scenario contains, before any derivation.
function Overview({ run: { config: c } }: { run: Run }) {
  const { E, B, F } = fieldsOf(c),
    unit = (u: string) => (c.scene === CUSTOM ? u : "");
  const rows = [
    ["Electric field", tex`\mathbf E`, E, unit("V/m")],
    ["Magnetic field", tex`\mathbf B`, B, unit("mT")],
    ...(F ? [["Mechanical force", tex`\mathbf F`, F, unit("eV/m")]] : []),
  ] as [string, string, typeof E, string][];
  return (
    <>
      <P>{scenarios[c.scene].story}</P>
      <h3>Fields in this scenario</h3>
      <div className="scroll">
        <table className="data facts">
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Expression</th>
              <th scope="col">In space</th>
              <th scope="col">In time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, symbol, fact, u]) => (
              <tr key={name}>
                <th scope="row">
                  {name} <M>{symbol}</M>
                  {u && fact && ` (${u})`}
                </th>
                <td>{fact ? <M>{fact.form}</M> : "None"}</td>
                <td>{fact?.space ?? "—"}</td>
                <td>{fact?.time ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Equations</h3>
      <div className="scroll">
        <table className="data facts">
          <tbody>
            {scenarios[c.scene].equations.map(([name, e]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>
                  <M>{tex`\displaystyle ` + e}</M>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// A run long enough to compare with theory. The live run serves if it has gone
// far enough, and otherwise a copy of it is taken further.
function settled(scene: number, live: Run | null) {
  const c = live?.config ?? preset(scene),
    run = live ?? new Run(c),
    turns =
      scene === POLAR || scene === COMPRESS
        ? Math.min(80, Math.max(14, 1.3 / c.w))
        : scene === 0
          ? 24
          : 14;
  const f = run.first,
    time = f[25] ? (turns * tau) / f[25] : (7 * run.size) / f[8];
  if (run.current[0] >= time || run.current[18]) return run;
  const copy = live ? new Run(c) : run;
  copy.advance(Math.min(400000, Math.ceil(time / f[16])));
  return copy;
}
export function TheoryPage({
  scene,
  live,
  read,
  leave,
}: {
  scene: number;
  live: Run | null;
  read: (scene: number) => void;
  leave: (scene: number) => void;
}) {
  const [run] = useState(() => settled(scene, live));
  const order = groups.flatMap(([, list]) => list),
    at = order.indexOf(scene);
  return (
    <div className="reader">
      <header>
        <button onClick={() => leave(scene)}>
          <ArrowLeft />
          {live ? "Return to simulation" : "Run this scenario"}
        </button>
        <Scenarios label="Theory" value={scene} choose={read} read={read} />
      </header>
      <Theory run={run} />
      <nav className="turn" aria-label="Other scenarios">
        {[order[at - 1], order[at + 1]].map((i, k) =>
          i === undefined ? (
            <span key={k} />
          ) : (
            <button key={k} onClick={() => read(i)}>
              <small>{k ? "Next" : "Previous"}</small>
              {choices[i]}
            </button>
          ),
        )}
      </nav>
    </div>
  );
}

function Theory({ run }: { run: Run }) {
  const v = values(run),
    { c, r } = v;
  const root = useRef<HTMLDivElement>(null),
    [at, mark] = useState(0);
  const Scene = [
    Mirror,
    Uniform,
    Crossed,
    Gradient,
    Curved,
    Force,
    Polarization,
    Compression,
    NonUniform,
    ElectricOnly,
    CustomFields,
  ][c.scene];
  const parts: [string, ReactNode][] = [
    ["Overview", <Overview run={run} />],
    ["Equation of motion", <Motion v={v} />],
    [
      [
        "Magnetic mirror theory",
        "Motion in a uniform field",
        "Drift in crossed fields",
        "Gradient drift",
        "Curvature and gradient drift",
        "Drift under a general force",
        "Polarization drift",
        "Adiabatic compression",
        "Finite Larmor radius",
        "Motion in an electric field",
        "Motion in the prescribed fields",
      ][c.scene],
      <Scene v={v} />,
    ],
    ["Numerical integration", <Integration v={v} />],
    ["Comparison with simulation", <Comparison v={v} />],
    ["Assumptions and limitations", <Limits v={v} />],
    ["References", <References />],
  ];
  // Mark the section being read in the contents.
  useEffect(() => {
    const page = document.documentElement;
    function locate() {
      const tops = [...root.current!.querySelectorAll(".manuscript > section")];
      const end = page.scrollTop + page.clientHeight >= page.scrollHeight - 4;
      const passed = tops.filter((s) => s.getBoundingClientRect().top < 150);
      mark(end ? tops.length - 1 : Math.max(0, passed.length - 1));
    }
    addEventListener("scroll", locate, { passive: true });
    return () => removeEventListener("scroll", locate);
  }, []);
  return (
    <div className="paper" ref={root}>
      <nav className="contents" aria-label="Contents">
        <ol>
          {parts.map(([title], i) => (
            <li key={title}>
              <button
                aria-current={i === at ? "true" : undefined}
                onClick={() =>
                  root.current!.querySelector("#part" + i)!.scrollIntoView()
                }
              >
                <span>{i || ""}</span>
                <span>{title}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="manuscript">
        <h1>{choices[c.scene]}</h1>
        <p className="byline">
          {scenarios[c.scene].effect}. {names[c.ion]}, {methods[c.method]}{" "}
          integrator, run to {scientific(unit(r[0], "s"))}
        </p>
        {parts.map(([title, body], i) => (
          <section id={"part" + i} key={title}>
            <h2>
              {i > 0 && <span>{i}</span>}
              {title}
            </h2>
            {body}
          </section>
        ))}
      </div>
    </div>
  );
}
