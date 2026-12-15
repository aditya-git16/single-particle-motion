//! Single particle dynamics. Positions and velocities are synchronized, in SI.
pub mod formula;
#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::*;
pub const EV: f64 = 1.602176634e-19;
pub const C: f64 = 299792458.;
pub type V = [f64; 3];
pub fn add(x: V, v: V, h: f64) -> V {
    std::array::from_fn(|i| x[i] + v[i] * h)
}
pub fn scale(x: V, h: f64) -> V {
    x.map(|a| a * h)
}
pub fn dot(x: V, y: V) -> f64 {
    x.iter().zip(y).map(|(a, b)| a * b).sum()
}
pub fn norm(x: V) -> f64 {
    dot(x, x).sqrt()
}
pub fn cross([a, b, c]: V, [x, y, z]: V) -> V {
    [b * z - c * y, c * x - a * z, a * y - b * x]
}
pub fn unit(x: V) -> V {
    if norm(x) > 0. {
        scale(x, 1. / norm(x))
    } else {
        [0., 0., 1.]
    }
}

#[derive(Clone, Copy)]
pub struct Field {
    pub b: f64,
    pub g: f64,
    pub a: f64,
    pub e: V,
    pub length: f64,
}
impl Field {
    pub fn at(self, [x, y, z]: V) -> V {
        scale(
            [
                -self.a * x * z,
                -self.a * y * z,
                1. + self.a * z * z + 0.5 * (2. * self.g * x).tanh(),
            ],
            self.b,
        )
    }
}
/// Magnetic and electric field at a position and time.
pub trait Lorentz {
    fn fields(&self, x: V, t: f64) -> (V, V);
}
impl Lorentz for Field {
    fn fields(&self, x: V, _: f64) -> (V, V) {
        (self.at(x), self.e)
    }
}
/// An analytic Field, or six formulas in the order Ex, Ey, Ez (V/m), Bx, By, Bz (mT).
pub struct Source {
    pub field: Field,
    pub formulas: Option<Vec<formula::Node>>,
    /// Uniform mechanical force per unit charge, V/m. It pushes exactly like E.
    pub force: V,
}
impl Lorentz for Source {
    fn fields(&self, p: V, t: f64) -> (V, V) {
        let Some(f) = &self.formulas else {
            return self.field.fields(p, t);
        };
        let v = [p[0], p[1], p[2], p[0].hypot(p[1]), t * 1e6];
        (
            std::array::from_fn(|i| f[i + 3].eval(&v) * 1e-3),
            std::array::from_fn(|i| f[i].eval(&v)),
        )
    }
}
struct Push<'a>(&'a Source);
impl Lorentz for Push<'_> {
    fn fields(&self, x: V, t: f64) -> (V, V) {
        let (b, e) = self.0.fields(x, t);
        (b, add(e, self.0.force, 1.))
    }
}
#[derive(Clone, Copy, Debug)]
pub struct State {
    pub x: V,
    pub v: V,
}
impl State {
    pub fn launch(x: V, b: V, speed: f64, pitch: f64, phase: f64) -> Self {
        let n = unit(b);
        let u = unit(cross(
            if n[1].abs() < 0.9 {
                [0., 1., 0.]
            } else {
                [0., 0., 1.]
            },
            n,
        ));
        let w = add(scale(u, phase.cos()), cross(n, u), phase.sin());
        Self {
            x,
            v: scale(
                add(
                    scale(
                        n,
                        if pitch == std::f64::consts::FRAC_PI_2 {
                            0.
                        } else {
                            pitch.cos()
                        },
                    ),
                    w,
                    if pitch == std::f64::consts::PI {
                        0.
                    } else {
                        pitch.sin()
                    },
                ),
                speed,
            ),
        }
    }
    fn shifted(self, d: Self, h: f64) -> Self {
        Self {
            x: add(self.x, d.x, h),
            v: add(self.v, d.v, h),
        }
    }
    pub fn integrate(self, f: &impl Lorentz, qm: f64, t: f64, h: f64, method: u32) -> Self {
        if method == 0 {
            return self.boris(f, qm, t, h);
        }
        let rhs = |s: State, t: f64| {
            let (b, e) = f.fields(s.x, t);
            State {
                x: s.v,
                v: scale(add(e, cross(s.v, b), 1.), qm),
            }
        };
        let a = rhs(self, t);
        if method == 1 {
            return self.shifted(a, h);
        }
        let b = rhs(self.shifted(a, h / 2.), t + h / 2.);
        let c = rhs(self.shifted(b, h / 2.), t + h / 2.);
        let d = rhs(self.shifted(c, h), t + h);
        self.shifted(a, h / 6.)
            .shifted(b, h / 3.)
            .shifted(c, h / 3.)
            .shifted(d, h / 6.)
    }
    // Drift to the midpoint, rotate with the Cayley transform, then finish the drift.
    // Both fields are taken at the midpoint in space and time.
    pub fn boris(self, f: &impl Lorentz, qm: f64, t: f64, h: f64) -> Self {
        let x = add(self.x, self.v, h / 2.);
        let k = qm * h / 2.;
        let (b, e) = f.fields(x, t + h / 2.);
        let t = scale(b, k);
        let vm = add(self.v, e, k);
        let prime = add(vm, cross(vm, t), 1.);
        let vp = add(vm, cross(prime, t), 2. / (1. + dot(t, t)));
        let v = add(vp, e, k);
        Self {
            x: add(x, v, h / 2.),
            v,
        }
    }
}
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub struct Orbit {
    f: Source,
    method: u32,
    s: State,
    m: f64,
    q: f64,
    h: f64,
    count: u32,
    stop: u32,
    k0: f64,
    x0: V,
    last_turn: [f64; 2],
    bounce: f64,
    reflection: f64,
    turns: u32,
    work: f64,
}
impl Orbit {
    /// Formula fields. The array is that of new, whose B0, R, g and E are unused.
    /// The text holds six lines: Ex, Ey, Ez, Bx, By, Bz.
    pub fn with_fields(p: &[f64], text: &str) -> Result<Self, String> {
        let nodes = text
            .split('\n')
            .map(formula::parse)
            .collect::<Result<Vec<_>, _>>()?;
        if nodes.len() != 6 {
            return Err("Six formulas are needed".into());
        }
        let mut plain = p.to_vec();
        (plain[6], plain[14]) = (1., 1.);
        (plain[11], plain[12], plain[13], plain[16]) = (0., 0., 0., 0.);
        let mut o = Self::new(&plain);
        o.f.formulas = Some(nodes);
        let (b, e) = o.f.fields(o.s.x, 0.);
        if !(norm(b) + norm(e)).is_finite() {
            return Err("The field is undefined at the launch point".into());
        }
        let speed = norm(o.s.v);
        o.s = State::launch(o.s.x, b, speed, p[3], p[4]);
        o.h = if p[14] > 0. {
            p[14]
        } else {
            o.pilot(p[7], speed)
        };
        Ok(o)
    }
    /// A fixed step from short trial runs. Each resolves the strongest field met,
    /// and lets neither field change by more than 4% of its peak in one step.
    fn pilot(&self, length: f64, speed: f64) -> f64 {
        let qm = (self.q / self.m).abs();
        let push = Push(&self.f);
        let limit = |b: f64, e: f64| {
            (0.08 / (qm * b))
                .min(0.02 * speed / (qm * e))
                .min(0.02 * length / speed)
        };
        let (b, e) = push.fields(self.s.x, 0.);
        let mut h = limit(norm(b), norm(e));
        let least = h * 1e-4;
        for _ in 0..10 {
            let (mut s, mut old) = (self.s, push.fields(self.s.x, 0.));
            let (mut peak, mut jump) = ([norm(old.0), norm(old.1)], [0_f64; 2]);
            for i in 0..2400 {
                let t = i as f64 * h;
                s = s.boris(&push, self.q / self.m, t, h);
                let now = push.fields(s.x, t + h);
                if !(norm(now.0) + norm(now.1) + norm(s.v)).is_finite() || norm(s.v) > 0.1 * C {
                    break;
                }
                peak = [peak[0].max(norm(now.0)), peak[1].max(norm(now.1))];
                jump[0] = jump[0].max(norm(add(now.0, old.0, -1.)));
                jump[1] = jump[1].max(norm(add(now.1, old.1, -1.)));
                old = now;
            }
            let mut next = limit(peak[0], peak[1]).min(h);
            for i in 0..2 {
                if jump[i] > 0.04 * peak[i] {
                    next = next.min(h * 0.04 * peak[i] / jump[i])
                }
            }
            if next > 0.9 * h || next < least {
                break;
            }
            h = next;
        }
        h
    }
    fn now(&self) -> f64 {
        self.h * self.count as f64
    }
    pub fn energy(&self) -> f64 {
        self.m * dot(self.s.v, self.s.v) / 2.
    }
    pub fn parallel(&self) -> f64 {
        dot(self.s.v, unit(self.f.fields(self.s.x, self.now()).0))
    }
}
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
impl Orbit {
    /// SI array: mass, signed charge, K, pitch, phase, B0, R, L, position (3),
    /// E (3), dt (zero for automatic), optional method (0/1/2), optional gradient,
    /// optional uniform force (3).
    /// Use positive m,K,L, nonzero q, R >= 1, B0 >= 0, and sub-0.1c launches.
    #[cfg_attr(target_arch = "wasm32", wasm_bindgen(constructor))]
    pub fn new(p: &[f64]) -> Self {
        let (m, q, b, r, l) = (p[0], p[1], p[5], p[6], p[7]);
        let g = p.get(16).copied().unwrap_or(0.);
        let f = Field {
            g,
            b,
            a: (r - 1.) / (l * l),
            length: l,
            e: [p[11], p[12], p[13]],
        };
        let x = [p[8], p[9], p[10]];
        let speed = (2. * p[2] / m).sqrt();
        assert!(
            m > 0.
                && q != 0.
                && p[2] > 0.
                && speed < 0.1 * C
                && b >= 0.
                && r >= 1.
                && l > 0.
                && p[14] >= 0.
                && p.iter().all(|v| v.is_finite())
        );
        let s = State::launch(x, f.at(x), speed, p[3], p[4]);
        let omega = (q / m).abs() * b * r;
        let auto = (0.08
            / omega.max((q / m).abs() * norm(f.at(x))).max(if g != 0. {
                1.5 * b * (q / m).abs()
            } else {
                0.
            }))
        .min(0.01 / (g.abs() * speed))
        .min(0.02 * l / (speed * r.sqrt()))
        .min(0.02 * speed / ((q / m).abs() * norm(f.e)));
        Self {
            f: Source {
                field: f,
                formulas: None,
                force: std::array::from_fn(|i| p.get(17 + i).copied().unwrap_or(0.) / q),
            },
            method: p.get(15).copied().unwrap_or(0.) as u32,
            s,
            m,
            q,
            h: if p[14] > 0. { p[14] } else { auto },
            count: 0,
            stop: 0,
            k0: p[2],
            x0: x,
            last_turn: [-1.; 2],
            bounce: f64::NAN,
            reflection: f64::NAN,
            turns: 0,
            work: 0.,
        }
    }
    pub fn step(&mut self) {
        if self.stop != 0 {
            return;
        }
        let prev = self.parallel();
        let t = self.now();
        let old = (self.s, self.f.fields(self.s.x, t));
        let old_b = norm(old.1 .0);
        self.s = self
            .s
            .integrate(&Push(&self.f), self.q / self.m, t, self.h, self.method);
        self.count += 1;
        if self.f.formulas.is_some() {
            let (b, e) = self.f.fields(self.s.x, self.now());
            // Trapezoidal work from end states, independent of the midpoint push.
            self.work += self.q * self.h / 2. * (dot(old.1 .1, old.0.v) + dot(e, self.s.v));
            if !(norm(b) + norm(e)).is_finite() {
                self.stop = 4;
                return;
            }
        }
        let v = self.parallel();
        if self.f.field.a > 0. && self.f.formulas.is_none() {
            if (prev > 0. && v <= 0.) || (prev < 0. && v >= 0.) {
                let i = (prev > 0.) as usize;
                let fraction = prev / (prev - v);
                let t = (self.count as f64 - 1. + fraction) * self.h;
                if self.last_turn[i] >= 0. {
                    self.bounce = t - self.last_turn[i]
                }
                self.last_turn[i] = t;
                if self.turns == 0 {
                    self.reflection = old_b + fraction * (norm(self.f.field.at(self.s.x)) - old_b)
                }
                self.turns += 1;
            }
            if self.s.x[2].abs() >= self.f.field.length {
                self.stop = 1
            }
        }
        if !norm(self.s.v).is_finite() || norm(self.s.v) >= 0.1 * C {
            self.stop = 2
        }
        if self.count >= 100_000_000 {
            self.stop = 3
        }
    }
    pub fn sample(&self) -> Vec<f64> {
        let State {
            x: [x, y, z],
            v: [u, v, w],
        } = self.s;
        let (b, e) = self.f.fields(self.s.x, self.now());
        let mag = norm(b);
        let omega = self.q.abs() * mag / self.m;
        let par = self.parallel();
        let perp = norm(cross(self.s.v, unit(b)));
        let k = self.energy();
        let moved = add(self.s.x, self.x0, -1.);
        let work = if self.f.formulas.is_some() {
            self.work
        } else {
            self.q * dot(self.f.field.e, moved)
        } + self.q * dot(self.f.force, moved);
        let valid = |n| if mag > 0. { n } else { f64::NAN };
        vec![
            self.h * self.count as f64,
            x,
            y,
            z,
            u,
            v,
            w,
            k / EV,
            norm(self.s.v),
            mag,
            valid(par),
            valid(perp),
            valid(perp / omega),
            valid(self.m * perp * perp / (2. * mag)),
            if norm(self.s.v) > 0. {
                valid(perp.atan2(par).to_degrees())
            } else {
                f64::NAN
            },
            (k - self.k0 - work) / self.k0,
            self.h,
            self.count as f64,
            self.stop as f64,
            self.bounce,
            self.reflection,
            self.turns as f64,
            b[0],
            b[1],
            b[2],
            omega,
            e[0],
            e[1],
            e[2],
        ]
    }
    /// Bx, By, Bz (T), Ex, Ey, Ez (V/m) at a position (m) and time (s).
    pub fn field(&self, x: f64, y: f64, z: f64, t: f64) -> Vec<f64> {
        let (b, e) = self.f.fields([x, y, z], t);
        [b, e].concat()
    }
    /// Field lines through seeds (x, y, z triples) at time t, for display.
    /// Each line has 2n + 1 points of x, y, z and field strength, a fixed
    /// distance ds apart. Strength is negative where the field points backwards
    /// along the line, so that a line can cross a null. Undefined points are NaN.
    pub fn trace(&self, electric: bool, seeds: &[f64], ds: f64, n: usize, t: f64) -> Vec<f64> {
        let at = |x: V| {
            let (b, e) = self.f.fields(x, t);
            if electric {
                e
            } else {
                b
            }
        };
        let mut out = vec![f64::NAN; seeds.len() / 3 * (2 * n + 1) * 4];
        for (line, seed) in out.chunks_mut((2 * n + 1) * 4).zip(seeds.chunks(3)) {
            let seed = [seed[0], seed[1], seed[2]];
            let first = at(seed);
            if !norm(first).is_finite() {
                continue;
            }
            for way in [1., -1.] {
                let mut x = seed;
                let mut ahead = scale(unit(first), way);
                for i in 0..=n {
                    let f = at(x);
                    if !norm(f).is_finite() {
                        break;
                    }
                    let j = if way > 0. { n + i } else { n - i } * 4;
                    line[j..j + 3].copy_from_slice(&x);
                    line[j + 3] = norm(f) * if dot(f, ahead) * way < 0. { -1. } else { 1. };
                    let along = |x: V| {
                        let f = at(x);
                        match norm(f) {
                            n if n > 0. => scale(f, if dot(f, ahead) < 0. { -1. } else { 1. } / n),
                            _ => ahead,
                        }
                    };
                    let a = along(x);
                    let b = along(add(x, a, ds / 2.));
                    let c = along(add(x, b, ds / 2.));
                    let d = along(add(x, c, ds));
                    let sum = add(add(add(a, b, 2.), c, 2.), d, 1.);
                    x = add(x, sum, ds / 6.);
                    ahead = d;
                }
            }
        }
        out
    }
}
/// Reads one formula. Returns an error message (empty if valid), TeX, and the
/// names among x, y, z, r and t that it uses.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub fn inspect(text: &str) -> Vec<String> {
    match formula::parse(text) {
        Err(e) => vec![e, String::new(), String::new()],
        Ok(node) => vec![
            String::new(),
            node.tex(),
            (0..5)
                .filter(|i| node.uses(*i))
                .map(|i| formula::NAMES[i])
                .collect(),
        ],
    }
}
#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
impl Orbit {
    pub fn formulas(p: &[f64], text: &str) -> Result<Orbit, String> {
        Self::with_fields(p, text)
    }
}
