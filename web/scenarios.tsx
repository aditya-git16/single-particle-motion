import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Config, CUSTOM, choices, inspect, slug } from "./model";
import { MathText as M } from "./type";

const tex = String.raw;
// What a field does in space and in time, with its expression.
type Fact = { form: string; space: string; time: string };
const uniform = (form: string): Fact => ({
  form,
  space: "Uniform",
  time: "Constant",
});
export type Scenario = {
  effect: string;
  E?: Fact;
  B?: Fact;
  F?: Fact;
  // What happens and why, in a few sentences.
  story: string;
  equations: [string, string][];
};
const steadyB = uniform(tex`B_0\,\hat{\mathbf z}`);
const lorentz = tex`m\,\dot{\mathbf v}=q\,\mathbf v\times\mathbf B`,
  full = tex`m\,\dot{\mathbf v}=q\,(\mathbf E+\mathbf v\times\mathbf B)`;
export const scenarios: Scenario[] = [
  {
    effect: "Reflection and the loss cone",
    B: {
      form: tex`B_0\left(-axz,\,-ayz,\,1+az^2\right)`,
      space: "Stronger toward both ends",
      time: "Constant",
    },
    story: tex`There is no electric field. The magnetic field is weakest in the middle and grows toward both ends, so its lines squeeze together there. As the particle moves into stronger field its motion along $\mathbf B$ turns into gyration. If enough of its velocity was across the field at launch, it stops and is reflected. Otherwise it escapes through an end.`,
    equations: [
      ["Motion", lorentz],
      ["Field shape", tex`a=\frac{R_{\mathrm m}-1}{L^2}`],
      ["Field line", tex`r^2(1+az^2)=\mathrm{const}`],
      ["Magnetic moment", tex`\mu=\frac{mv_\perp^2}{2B}\simeq\mathrm{const}`],
      [
        "Mirror force",
        tex`m\dot v_\parallel=-\mu\,\frac{\partial B}{\partial s}`,
      ],
      [
        "Turning field",
        tex`B_{\mathrm{turn}}=\frac{B_{\mathrm i}}{\sin^2\alpha_0}`,
      ],
      [
        "Loss cone",
        tex`\sin\alpha_{\mathrm c}=\sqrt{\frac{B_{\mathrm i}}{B_{\max}}}`,
      ],
      ["Bounce period", tex`T_{\mathrm b}=2\pi\sqrt{\frac{m}{2\mu B_0a}}`],
    ],
  },
  {
    effect: "Gyration and helical motion",
    B: steadyB,
    story: tex`There is no electric field. The magnetic field has the same strength and direction everywhere and never changes. The magnetic force is always at right angles to the velocity, so it bends the path into a circle without changing the speed. Motion along the field is untouched, and the two together make a helix.`,
    equations: [
      ["Motion", lorentz],
      ["Gyrofrequency", tex`\omega_{\mathrm c}=\frac{|q|B_0}{m}`],
      [
        "Larmor radius",
        tex`\rho_{\mathrm L}=\frac{v_\perp}{\omega_{\mathrm c}}`,
      ],
      [
        "Transverse velocity",
        tex`v_x=v_\perp\cos(\phi_0-\Omega t),\quad v_y=v_\perp\sin(\phi_0-\Omega t),\quad\Omega=\frac{qB_0}{m}`,
      ],
      ["Parallel velocity", tex`v_z=\mathrm{const}`],
      ["Kinetic energy", tex`K=\tfrac12mv^2=\mathrm{const}`],
    ],
  },
  {
    effect: "E × B drift",
    E: uniform(tex`(E_x,\,E_y,\,E_z)`),
    B: steadyB,
    story: tex`Both fields are the same everywhere and never change. The electric field speeds the particle up on one side of its orbit and slows it down on the other. The orbit is therefore wider on one side and does not close. The whole circle drifts at right angles to both fields, at the same velocity for every particle.`,
    equations: [
      ["Motion", full],
      ["Drift velocity", tex`\mathbf v_E=\frac{\mathbf E\times\mathbf B}{B^2}`],
      ["Parallel velocity", tex`v_z=v_{z,0}+\frac{qE_z}{m}\,t`],
      ["Kinetic energy", tex`K=K_0+q\,\mathbf E\cdot(\mathbf x-\mathbf x_0)`],
    ],
  },
  {
    effect: "Grad-B drift",
    B: {
      form: tex`B_0\left[1+\tfrac12\tanh(2gx)\right]\hat{\mathbf z}`,
      space: "Strength varies along x",
      time: "Constant",
    },
    story: tex`There is no electric field. The magnetic field always points along $z$ but is stronger on one side. The orbit curves more tightly in the strong part and less in the weak part, so the two halves do not match. The particle drifts at right angles to both the field and its gradient, and opposite charges drift in opposite directions.`,
    equations: [
      ["Motion", lorentz],
      ["Average force", tex`\mathbf F=-\mu\nabla B`],
      [
        "Drift velocity",
        tex`\mathbf v_{\nabla B}=\frac{\mu}{qB^2}\,\mathbf B\times\nabla B`,
      ],
      [
        "In this field",
        tex`v_{\mathrm Dy}=\frac{mv_\perp^2}{2qB^2}\,\frac{\partial B}{\partial x}`,
      ],
    ],
  },
  {
    effect: "Curvature drift",
    B: {
      form: tex`\frac{B_0R_{\mathrm c}}{R}\,\hat{\boldsymbol\varphi}`,
      space: "Circular lines, strength falls as 1/R",
      time: "Constant",
    },
    story: tex`There is no electric field. The magnetic field lines are circles, as around a straight current, and the field is stronger on the inside. A particle that follows a bent line feels a centrifugal force outward. That force and the gradient both push across $\mathbf B$, so the particle drifts steadily along the axis of the circles.`,
    equations: [
      ["Motion", lorentz],
      [
        "Centrifugal force",
        tex`\mathbf F_\kappa=\frac{mv_\parallel^2}{R}\,\hat{\mathbf R}`,
      ],
      [
        "Gradient force",
        tex`-\mu\nabla B=\frac{mv_\perp^2}{2R}\,\hat{\mathbf R}`,
      ],
      [
        "Total drift",
        tex`\mathbf v_{\mathrm D}=\frac{m}{qB^2R}\left(v_\parallel^2+\tfrac12v_\perp^2\right)\hat{\mathbf R}\times\mathbf B`,
      ],
    ],
  },
  {
    effect: "General force drift, such as gravity",
    B: steadyB,
    F: uniform(tex`(F_x,\,F_y,\,F_z)`),
    story: tex`There is no electric field. A steady mechanical force, such as gravity, acts on a particle in a uniform and constant magnetic field. The particle does not fall along the force. It drifts sideways, at right angles to both the force and $\mathbf B$. Because the charge does not cancel, ions and electrons drift in opposite directions.`,
    equations: [
      ["Motion", tex`m\,\dot{\mathbf v}=q\,\mathbf v\times\mathbf B+\mathbf F`],
      [
        "Drift velocity",
        tex`\mathbf v_F=\frac{\mathbf F\times\mathbf B}{qB^2}`,
      ],
      [
        "For gravity",
        tex`\mathbf v_g=\frac{m\,\mathbf g\times\mathbf B}{qB^2}`,
      ],
      ["Kinetic energy", tex`K=K_0+\mathbf F\cdot(\mathbf x-\mathbf x_0)`],
    ],
  },
  {
    effect: "Polarization drift",
    E: {
      form: tex`E_0\sin(\omega t)\,\hat{\mathbf x}`,
      space: "Uniform",
      time: "Oscillates at ω",
    },
    B: steadyB,
    story: tex`The magnetic field is uniform and constant. The electric field is the same everywhere but swings back and forth in time. The $\mathbf E\times\mathbf B$ drift follows it. Since that drift keeps changing, the particle's inertia adds a second, smaller drift along $\mathbf E$ itself. Together they carry the guiding centre around an ellipse.`,
    equations: [
      ["Motion", full],
      [
        "E × B drift",
        tex`\mathbf v_E=-\frac{E_0}{B_0}\sin(\omega t)\,\hat{\mathbf y}`,
      ],
      [
        "Polarization drift",
        tex`\mathbf v_{\mathrm p}=\frac{m}{qB^2}\,\frac{d\mathbf E_\perp}{dt}`,
      ],
      [
        "Ellipse half-widths",
        tex`X=\frac{m|E_0|}{|q|B_0^2},\qquad Y=\frac{|E_0|}{\omega B_0}`,
      ],
      ["Valid when", tex`\omega\ll\omega_{\mathrm c}`],
    ],
  },
  {
    effect: "Adiabatic compression and heating",
    E: {
      form: tex`\tfrac12\dot B_z\,(y,\,-x,\,0)`,
      space: "Circles the z axis, grows with radius",
      time: "Follows the change of B",
    },
    B: {
      form: tex`\left[B_0+\tfrac12(B_1-B_0)(1-\cos\omega t)\right]\hat{\mathbf z}`,
      space: "Uniform",
      time: "Rises and falls at ω",
    },
    story: tex`The magnetic field is the same everywhere but slowly rises and falls. By Faraday's law this creates a circling electric field, which does work on the particle during every gyration. Its energy rises and falls with $B$, its orbit shrinks and grows, and its guiding centre moves in and out with the field lines.`,
    equations: [
      ["Motion", full],
      [
        "Faraday's law",
        tex`\nabla\times\mathbf E=-\frac{\partial\mathbf B}{\partial t}`,
      ],
      ["Energy per turn", tex`\delta K_\perp=\mu\,\delta B`],
      ["Magnetic moment", tex`\mu=\frac{K_\perp}{B}\simeq\mathrm{const}`],
      ["Guiding centre", tex`r^2B\simeq\mathrm{const}`],
      ["Valid when", tex`\omega\ll\omega_{\mathrm c}`],
    ],
  },
  {
    effect: "Finite Larmor radius",
    E: {
      form: tex`E_0\cos(2\pi x/\lambda)\,\hat{\mathbf x}`,
      space: "Varies along x",
      time: "Constant",
    },
    B: steadyB,
    story: tex`The magnetic field is uniform and constant. The electric field is constant in time but changes with position. A particle with a large orbit passes through strong and weak electric field in every turn and responds to the average. It drifts more slowly than the field at its centre would suggest.`,
    equations: [
      ["Motion", full],
      [
        "Average over the orbit",
        tex`\langle E_x\rangle=E_0\cos(kx_{\mathrm c})\,J_0(k\rho),\qquad k=\frac{2\pi}{\lambda}`,
      ],
      ["Drift velocity", tex`v_y=-\frac{\langle E_x\rangle}{B_0}`],
      [
        "For small orbits",
        tex`\mathbf v_E\simeq\left(1+\tfrac14\rho^2\nabla^2\right)\frac{\mathbf E\times\mathbf B}{B^2}`,
      ],
    ],
  },
  {
    effect: "Acceleration along E",
    E: uniform(tex`(E_x,\,E_y,\,E_z)`),
    story: tex`There is no magnetic field. The electric field is the same everywhere and never changes, so the force is constant. The particle moves like a projectile under gravity. Its velocity across $\mathbf E$ stays the same while its velocity along $\mathbf E$ changes steadily, and the path is a parabola.`,
    equations: [
      ["Motion", tex`m\,\dot{\mathbf v}=q\,\mathbf E`],
      ["Velocity", tex`\mathbf v=\mathbf v_0+\frac{q\mathbf E}{m}\,t`],
      [
        "Position",
        tex`\mathbf x=\mathbf x_0+\mathbf v_0t+\frac{q\mathbf E}{2m}\,t^2`,
      ],
      ["Kinetic energy", tex`K=K_0+q\,\mathbf E\cdot(\mathbf x-\mathbf x_0)`],
    ],
  },
  {
    effect: "Your own E(x, y, z, t) and B(x, y, z, t)",
    story: tex`You set every component of both fields, as numbers or as formulas in position and time. The solver follows the particle through exactly those fields. The sections below check whether such fields can exist and which drifts to expect.`,
    equations: [
      ["Motion", full],
      ["Allowed magnetic fields", tex`\nabla\cdot\mathbf B=0`],
      [
        "Link between the fields",
        tex`\nabla\times\mathbf E=-\frac{\partial\mathbf B}{\partial t}`,
      ],
      [
        "Leading drifts",
        tex`\mathbf v_{\mathrm D}=\frac{\mathbf E\times\mathbf B}{B^2}+\frac{\mu\,\mathbf B\times\nabla B+mv_\parallel^2\,\mathbf B\times\boldsymbol\kappa}{qB^2}+\frac{m}{qB^2}\frac{\partial\mathbf E_\perp}{\partial t}`,
      ],
    ],
  },
];
// How three formulas depend on position and time, read from the formulas.
export function dependence(f: string[]) {
  const names = f.map((s) => inspect(s)[2]).join("");
  const on = [..."xyzr"].filter((v) => names.includes(v));
  return {
    space: on.length ? "Varies with " + on.join(", ") : "Uniform",
    time: names.includes("t") ? "Varies" : "Constant",
  };
}
// The fields of a running scenario. Custom fields are described from their text.
export function fieldsOf(c: Config): Pick<Scenario, "E" | "B" | "F"> {
  if (c.scene !== CUSTOM) return scenarios[c.scene];
  const read = (from: number): Fact | undefined => {
    const f = c.f.slice(from, from + 3),
      parts = f.map((s) => inspect(s)[1]);
    if (parts.every((s) => /^-?0$/.test(s))) return undefined;
    const terms = parts
      .map((s, i) => [s, "xyz"[i]])
      .filter(([s]) => !/^-?0$/.test(s))
      .map(([s, axis]) =>
        /^[\d.]+$/.test(s)
          ? tex`${s}\,\hat{\mathbf ${axis}}`
          : tex`\left(${s}\right)\hat{\mathbf ${axis}}`,
      );
    return {
      form: tex`\begin{aligned}&${terms.join(tex`\\&+`)}\end{aligned}`,
      ...dependence(f),
    };
  };
  return {
    E: read(0),
    B: read(3),
    F:
      c.fx || c.fy || c.fz
        ? uniform(tex`(${c.fx},\,${c.fy},\,${c.fz})`)
        : undefined,
  };
}

export const groups: [string, number[]][] = [
  ["Uniform and constant fields", [1, 9, 2, 5]],
  ["Fields that vary in space", [3, 4, 0, 8]],
  ["Fields that vary in time", [6, 7]],
  ["Your own fields", [10]],
];
const brief = (f?: Fact) =>
  !f
    ? "None"
    : f.space === "Uniform"
      ? f.time === "Constant"
        ? "Uniform, constant"
        : "Uniform, varies in time"
      : f.time === "Constant"
        ? "Varies in space"
        : "Varies in space and time";

// The scenario chooser. Each row runs a scenario or opens its theory page.
export function Scenarios({
  value,
  choose,
  read,
  label = "Scenario",
}: {
  label?: string;
  value: number;
  choose: (scene: number) => void;
  read: (scene: number) => void;
}) {
  const [open, set] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    root.current!.querySelector<HTMLElement>("[aria-current]")?.focus();
    const press = (e: PointerEvent) => {
      if (!root.current!.contains(e.target as Node)) set(false);
    };
    document.addEventListener("pointerdown", press, true);
    return () => document.removeEventListener("pointerdown", press, true);
  }, [open]);
  function key(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      set(false);
      button.current!.focus();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (!open) return set(true);
    const rows = [
      ...root.current!.querySelectorAll<HTMLElement>("[data-scene]"),
    ];
    const at = rows.indexOf(document.activeElement as HTMLElement),
      step = e.key === "ArrowDown" ? 1 : -1;
    rows[(at + step + rows.length) % rows.length].focus();
  }
  return (
    <div className="scenarios" ref={root} onKeyDown={key}>
      <button
        ref={button}
        className="current"
        aria-label={"Scenario: " + choices[value]}
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        <span className="label">{label}</span>
        <span className="value">{choices[value]}</span>
        <ChevronDown />
      </button>
      {open && (
        <div className="sheet" role="dialog" aria-label="Choose a scenario">
          <div className="row head" aria-hidden="true">
            <span>Scenario</span>
            <span>
              Electric field <M>{"\\mathbf E"}</M>
            </span>
            <span>
              Magnetic field <M>{"\\mathbf B"}</M>
            </span>
            <span />
          </div>
          {groups.map(([title, list]) => (
            <section key={title}>
              <h3>{title}</h3>
              {list.map((i) => {
                const s = scenarios[i];
                return (
                  <div className="row" key={i}>
                    <button
                      data-scene={i}
                      aria-current={i === value ? "true" : undefined}
                      onClick={() => {
                        set(false);
                        button.current!.focus();
                        choose(i);
                      }}
                    >
                      <span>
                        <b>{choices[i]}</b>
                        <small>{s.effect}</small>
                      </span>
                      <span className={s.E || i === CUSTOM ? "e" : "none"}>
                        {i === CUSTOM ? "Any formula" : brief(s.E)}
                      </span>
                      <span className={s.B || i === CUSTOM ? "b" : "none"}>
                        {i === CUSTOM ? "Any formula" : brief(s.B)}
                      </span>
                    </button>
                    <a
                      href={"#theory/" + slug(i)}
                      aria-label={"Theory of " + choices[i]}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        set(false);
                        read(i);
                      }}
                    >
                      Theory
                    </a>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
