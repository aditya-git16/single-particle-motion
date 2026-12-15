//! Formula parsing, and each formula scenario against a result derived independently.
use spm::formula::parse;
use spm::*;
use std::f64::consts::{PI, TAU};
const M: f64 = 1.672621926e-27;
fn value(s: &str) -> f64 {
    parse(s).unwrap().eval(&[2., 3., 5., 13_f64.sqrt(), 7.])
}
#[test]
fn parsing() {
    for (s, v) in [
        ("1 + 2*3", 7.),
        ("-x^2", -4.),
        ("2^-1", 0.5),
        ("2^3^2", 512.),
        ("8/2/2", 2.),
        ("8 - 2 - 2", 4.),
        ("2x y", 12.),
        ("2 sin(pi/2)(x + 1)", 6.),
        ("1.5e-3*z", 7.5e-3),
        ("2e", 2. * std::f64::consts::E),
        ("r^2", 13.),
        ("max(x, t) − min(x, t)", 5.),
        ("--x", 2.),
        ("step(t - 8) + step(t - 7)", 1.),
        ("sqrt(abs(-16)) + atan2(0, 1)", 4.),
        ("π·x", TAU),
    ] {
        assert!((value(s) - v).abs() < 1e-12 * v.abs().max(1.), "{s}");
    }
    for s in [
        "",
        "1 +",
        "(x",
        "x)",
        "foo",
        "sin x",
        "sin(x, y)",
        "min(x)",
        "1..2",
        "x $ y",
        "1e999",
        "xy",
    ] {
        assert!(parse(s).is_err(), "{s}");
    }
    assert!(parse(&"(".repeat(300)).is_err());
    assert!(parse(&"2^".repeat(150)).is_err());
    assert!(parse(&"-".repeat(399)).is_err());
    assert_eq!(
        inspect("2*(x+1)/r^2")[1],
        r"\frac{2\,\left(x+1\right)}{r^{2}}"
    );
    assert_eq!(inspect("x - (y - 3*2)")[1], r"x-\left(y-3\cdot 2\right)");
    assert_eq!(inspect("-2*x*(-3)")[1], r"-2\,x\,\left(-3\right)");
    assert_eq!(inspect("cos(2*pi*t)*y")[2], "yt");
}
fn launch(ev: f64, pitch: f64, at: V) -> Vec<f64> {
    let mut p = vec![M, EV, ev * EV, pitch.to_radians(), 0., 0.05, 1., 1.];
    p.extend(at);
    p.extend([0.; 9]);
    p
}
fn run(p: &[f64], text: [&str; 6]) -> Orbit {
    Orbit::with_fields(p, &text.join("\n")).unwrap()
}
/// Guiding centre x + m (v - u) x B / (q B²), where u is a known drift.
fn centre(s: &[f64], q: f64, u: V) -> V {
    let b = [s[22], s[23], s[24]];
    let w = add([s[4], s[5], s[6]], u, -1.);
    add([s[1], s[2], s[3]], cross(w, b), M / (q * dot(b, b)))
}
#[test]
fn matches_analytic_fields() {
    let mut p = launch(1500., 70., [0.02, 0., 0.]);
    p[14] = 1e-8;
    let mut f = run(&p, ["1500", "300", "20", "0", "0", "50*(1+0.5*tanh(2*x))"]);
    (p[11], p[12], p[13], p[16]) = (1500., 300., 20., 1.);
    let mut a = Orbit::new(&p);
    for _ in 0..5000 {
        f.step();
        a.step();
    }
    let (f, a) = (f.sample(), a.sample());
    for i in 0..15 {
        assert!((f[i] - a[i]).abs() <= 1e-9 * a[i].abs().max(1e-12), "{i}");
    }
    // The work integral is trapezoidal here, so it has a step error.
    assert!(f[15].abs() < 1e-4, "{}", f[15]);
}
/// Orders two and four with a force that depends on time. Exact solution of
/// v' = cos(2t) along B with qm = 1.
#[test]
fn time_centred() {
    struct Wave;
    impl Lorentz for Wave {
        fn fields(&self, _: V, t: f64) -> (V, V) {
            ([0., 0., 1.], [0., 0., (2. * t).cos()])
        }
    }
    let error = |n: usize, method| {
        let h = 3. / n as f64;
        let s = (0..n).fold(
            State {
                x: [0.; 3],
                v: [0.; 3],
            },
            |s, i| s.integrate(&Wave, 1., i as f64 * h, h, method),
        );
        (s.v[2] - 6_f64.sin() / 2.).abs()
    };
    assert!((3.9..4.1).contains(&(error(64, 0) / error(128, 0))));
    assert!((15.5..16.5).contains(&(error(32, 2) / error(64, 2))));
}
/// Vacuum field 1/R around an axis: v = m (v∥² + v⊥²/2) / (q B R).
#[test]
fn curvature_drift() {
    for sign in [1., -1.] {
        let mut p = launch(20., 45., [0.; 3]);
        p[1] *= sign;
        let mut o = run(
            &p,
            [
                "0",
                "0",
                "0",
                "-50*z/((x+1)^2+z^2)",
                "0",
                "50*(x+1)/((x+1)^2+z^2)",
            ],
        );
        let a = o.sample();
        let expect = -M * (a[10].powi(2) + a[11].powi(2) / 2.) / (p[1] * a[9]);
        for _ in 0..40000 {
            o.step()
        }
        let s = o.sample();
        let moved = centre(&s, p[1], [0.; 3])[1] - centre(&a, p[1], [0.; 3])[1];
        let ratio = moved / s[0] / expect;
        println!("curvature drift over theory {ratio}");
        assert!((ratio - 1.).abs() < 0.01);
        // It stays on its magnetic surface.
        assert!((s[9] / a[9] - 1.).abs() < 0.03);
    }
}
#[test]
fn force_drift() {
    for q in [EV, -EV, 2. * EV] {
        let mut p = launch(100., 90., [0.; 3]);
        (p[1], p[17]) = (q, -1500. * EV);
        let mut o = run(&p, ["0", "0", "0", "0", "0", "50"]);
        let u = [0., 1500. * EV / (q * 0.05), 0.];
        let a = centre(&o.sample(), q, u);
        for _ in 0..4000 {
            o.step()
        }
        let s = o.sample();
        let v = scale(add(centre(&s, q, u), a, -1.), 1. / s[0]);
        assert!((v[1] / u[1] - 1.).abs() < 1e-3 && v[0].abs() < 1e-3 * u[1].abs());
        assert!(s[15].abs() < 1e-9);
    }
}
/// A steady ramp of E gives exactly m E' / (q B²) along E. The Boris phase lag
/// moves the end of the last gyration by order h², so check that it vanishes.
#[test]
fn polarization_drift() {
    let error = |n: usize| {
        let mut p = launch(50., 90., [0.; 3]);
        p[14] = TAU * M / (EV * 0.05) / n as f64;
        let mut o = run(&p, ["500*t", "0", "0", "0", "0", "50"]);
        for _ in 0..10 * n {
            o.step()
        }
        let s = o.sample();
        s[1] / s[0] / (M * 5e8 / (EV * 0.05 * 0.05)) - 1.
    };
    let (coarse, fine) = (error(200), error(800));
    println!("polarization drift relative error {coarse}, with h/4 {fine}");
    assert!(fine.abs() < 2e-3 && (15.0..17.0).contains(&(coarse / fine)));
}
/// Faraday's law is included, so the moment and the enclosed flux both survive
/// a slow threefold compression and the energy follows B.
#[test]
fn compression() {
    let p = launch(200., 90., [0.2, 0., 0.]);
    let w = 0.005 * EV * 0.05 / M * 1e-6;
    let b = format!("50*(1+(1-cos({w}*t)))");
    let ex = format!("25*{w}*1000*sin({w}*t)*y");
    let ey = format!("-25*{w}*1000*sin({w}*t)*x");
    let mut o = run(&p, [&ex, &ey, "0", "0", "0", &b]);
    let a = o.sample();
    let g0 = centre(&a, EV, [0.; 3]);
    while o.sample()[0] < PI / w * 1e-6 {
        for _ in 0..50 {
            o.step()
        }
    }
    let s = o.sample();
    let g = centre(&s, EV, [0.; 3]);
    let flux = g[0].hypot(g[1]).powi(2) * s[9] / (g0[0].hypot(g0[1]).powi(2) * a[9]);
    println!(
        "B ratio {} moment ratio {} flux ratio {flux}",
        s[9] / a[9],
        s[13] / a[13]
    );
    assert!((s[9] / a[9] - 3.).abs() < 1e-3);
    assert!((s[13] / a[13] - 1.).abs() < 0.01 && (flux - 1.).abs() < 0.01);
    assert!((s[7] / a[7] / 3. - 1.).abs() < 0.01 && s[15].abs() < 1e-3);
}
/// E = E0 cos(kx): the orbit average is J0(kρ), close to 1 - k²ρ²/4.
#[test]
fn finite_larmor_radius() {
    let p = launch(1500., 90., [0.; 3]);
    let mut o = run(&p, ["200*cos(2*pi*x/0.8)", "0", "0", "0", "0", "50"]);
    let a = o.sample();
    let z = TAU / 0.8 * a[12];
    let bessel = (0..1000)
        .map(|i| (z * (TAU * i as f64 / 1000.).sin()).cos() / 1000.)
        .sum::<f64>();
    let y0 = centre(&a, EV, [0.; 3])[1];
    for _ in 0..40000 {
        o.step()
    }
    let s = o.sample();
    let v = (centre(&s, EV, [0.; 3])[1] - y0) / s[0] / (-200. / 0.05);
    println!("drift {v}, J0 {bessel}, second order {}", 1. - z * z / 4.);
    assert!((v / bessel - 1.).abs() < 0.01);
}
#[test]
fn electric_only() {
    let p = launch(1500., 45., [0.; 3]);
    let mut o = run(&p, ["-1000", "0", "0", "0", "0", "0"]);
    let a = o.sample();
    for _ in 0..2000 {
        o.step()
    }
    let s = o.sample();
    let x = a[4] * s[0] - 1000. * EV / M * s[0] * s[0] / 2.;
    assert!((s[1] / x - 1.).abs() < 1e-9 && s[15].abs() < 1e-9 && s[12].is_nan());
}
/// On resonance a linear field E0 adds q E0 t / 2m to the transverse speed.
#[test]
fn cyclotron_resonance() {
    let p = launch(10., 90., [0.; 3]);
    let w = EV * 0.05 / M * 1e-6;
    let mut o = run(&p, [&format!("500*cos({w}*t)"), "0", "0", "0", "0", "50"]);
    for _ in 0..20000 {
        o.step()
    }
    let s = o.sample();
    let gain = (s[11] - (20. * EV / M).sqrt()) / (EV * 500. * s[0] / (2. * M));
    println!("resonant gain over theory {gain}");
    assert!((gain - 1.).abs() < 0.02);
}
/// Symmetry about z conserves m r vφ + q r Aφ even where the moment is not exact.
#[test]
fn axisymmetric_momentum() {
    // Tokamak: B0 R0 = 0.15 T m and poloidal field 0.075 T (r - R0, z) / r.
    let flux = |s: &[f64]| ((s[1].hypot(s[2]) - 1.).powi(2) + s[3].powi(2)) / 2. * 0.075;
    let p = launch(300., 75., [1.3, 0., 0.]);
    let mut o = run(
        &p,
        [
            "0",
            "0",
            "0",
            "-150*y/r^2 - 75*z*x/r^2",
            "150*x/r^2 - 75*z*y/r^2",
            "75*(r-1)/r",
        ],
    );
    let momentum = |s: &[f64]| M * (s[1] * s[5] - s[2] * s[4]) + EV * flux(s);
    let a = o.sample();
    let (mut worst, mut turns, mut before) = (0_f64, 0, a[10]);
    for _ in 0..60000 {
        o.step();
        let s = o.sample();
        worst = worst.max((momentum(&s) / momentum(&a) - 1.).abs());
        turns += (s[10] * before < 0.) as u32;
        before = s[10];
    }
    println!("canonical momentum change {worst}, reversals {turns}");
    assert!(worst < 1e-3 && turns >= 4);
}
#[test]
fn bad_fields() {
    let p = launch(100., 45., [0.1, 0., 0.]);
    let zero = "0\n0\n0\n0\n0\n";
    assert!(Orbit::with_fields(&p, &(zero.to_string() + "1/0")).is_err());
    assert!(Orbit::with_fields(&p, zero).is_err());
    // ln(0.11 - x) stops existing shortly after launch.
    let mut o = Orbit::with_fields(&p, &(zero.to_string() + "ln(0.101-x)")).unwrap();
    for _ in 0..100000 {
        o.step()
    }
    assert_eq!(o.sample()[18], 4.);
    // A drive far faster than the gyration must still be resolved.
    let o = run(&p, ["1000*sin(300*t)", "0", "0", "0", "0", "50"]);
    assert!(o.sample()[16] * 3e8 < 0.1);
}
