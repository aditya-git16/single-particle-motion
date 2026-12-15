use spm::*;
use std::f64::consts::TAU;
fn field(a: f64) -> Field {
    Field {
        a,
        b: 1.,
        g: 0.,
        length: 1.,
        e: [0.; 3],
    }
}
fn initial() -> State {
    State {
        x: [0.; 3],
        v: [1., 0., 0.3],
    }
}
fn advance(n: usize) -> State {
    (0..n).fold(initial(), |s, _| {
        s.boris(&field(0.), 1., 0., TAU / n as f64)
    })
}
#[test]
fn gyro() {
    let mut s = initial();
    for _ in 0..1000 {
        s = s.boris(&field(0.), 1., 0., 0.001);
        assert!((norm(s.v) - norm(initial().v)).abs() < 1e-12);
        assert!((s.x[0].hypot(s.x[1] + 1.) - 1.).abs() < 1e-12);
    }
    assert!((s.x[2] - 0.3).abs() < 1e-12);
    assert!((-s.v[1].atan2(s.v[0]) - 1.).abs() < 1e-7);
    assert!(initial().boris(&field(0.), -1., 0., 0.01).v[1] > 0.);
}
#[test]
fn order() {
    let error = |n| norm(add(advance(n).v, initial().v, -1.));
    assert!((3.95..4.05).contains(&(error(64) / error(128))));
}
#[test]
fn solenoidal() {
    for p in [[0.1, -0.3, 0.7], [-0.4, 0.2, -0.6], [0.; 3]] {
        let div: f64 = (0..3)
            .map(|i| {
                let mut d = [0.; 3];
                d[i] = 1e-5;
                (field(3.).at(add(p, d, 1.))[i] - field(3.).at(add(p, d, -1.))[i]) / 2e-5
            })
            .sum();
        assert!(div.abs() < 1e-9)
    }
}
#[test]
fn weak() {
    for b in [0., 1e-25] {
        let s = initial().boris(&Field { b, ..field(0.) }, 1., 0., 1.);
        assert_eq!(s.x[0], 1.);
        assert!(s.v[1].abs() < 1e-20);
    }
}
#[test]
fn mirror() {
    for angle in [15_f64, 50.] {
        let mut o = Orbit::new(&[
            1.,
            1.,
            0.00005,
            angle.to_radians(),
            0.,
            1.,
            4.,
            1.,
            0.,
            0.,
            0.,
            0.,
            0.,
            0.,
            0.,
        ]);
        let mu = o.sample()[13];
        let mut peak = 0_f64;
        for _ in 0..22000 {
            o.step();
            let r = o.sample();
            peak = peak.max((r[13] / mu - 1.).abs());
            assert!(r[15].abs() < 1e-11);
        }
        let r = o.sample();
        println!(
            "pitch {angle}, turns {}, peak moment residual {peak}, reflection {}",
            r[21], r[20]
        );
        assert!(peak < 0.01);
        if angle > 30. {
            assert!(r[21] >= 2. && r[18] == 0.);
            assert!((r[20] * angle.to_radians().sin().powi(2) - 1.).abs() < 0.01)
        } else {
            assert_eq!(r[18], 1.)
        }
    }
}
#[test]
fn rk4_order() {
    let err = |n: usize| {
        let s = (0..n).fold(initial(), |s, _| {
            s.integrate(&field(0.), 1., 0., TAU / n as f64, 2)
        });
        norm(add(s.v, initial().v, -1.))
    };
    assert!((15.9..16.1).contains(&(err(64) / err(128))));
}
#[test]
fn same_launch_and_euler_growth() {
    let mut p = [
        1., 1., 0.5, 1., 0.2, 1., 3., 1., 0.1, -0.2, 0.5, 0., 0., 0., 0., 0.,
    ];
    let a = Orbit::new(&p).sample();
    assert!((a[14].to_radians() - 1.).abs() < 1e-13);
    for method in [1., 2.] {
        p[15] = method;
        let mut o = Orbit::new(&p);
        assert_eq!(o.sample()[..18], a[..18]);
        o.step();
        if method == 1. {
            assert!(o.sample()[15] > 0.)
        }
    }
}
#[test]
fn crossed() {
    for qm in [-1_f64, 1., 2.] {
        let f = Field {
            e: [0.1, 0.2, 0.],
            ..field(0.)
        };
        let h = TAU / qm.abs() / 2048.;
        let s = (0..2048).fold(initial(), |s, _| s.boris(&f, qm, 0., h));
        let v = scale(s.x, 1. / (h * 2048.));
        assert!(norm(add(v, [0.2, -0.1, 0.3], -1.)) < 1e-6);
    }
}
#[test]
fn gradient() {
    for qm in [-1., 1.] {
        let f = Field {
            g: 0.005,
            ..field(0.)
        };
        let s = (0..100000).fold(initial(), |s, _| s.boris(&f, qm, 0., 0.01));
        let gy = s.x[1] - s.v[0] / (qm * f.at(s.x)[2]) + 1. / qm;
        assert!((gy / (2.5 / qm) - 1.).abs() < 0.01)
    }
}
#[test]
fn singular_diagnostics() {
    let mut o = Orbit::new(&[1., 1., 0.5, 0., 0., 0., 1., 1., 0., 0., 0., 0., 0., 0., 0.]);
    o.step();
    let s = o.sample();
    assert!(s[0].is_finite() && s[0] > 0. && s[12].is_nan() && s[13].is_nan() && s[25] == 0.);
    assert_eq!(s[0], s[3]);
}
#[test]
fn planar_symmetry() {
    let mut o = Orbit::new(&[
        1.,
        1.,
        0.5,
        TAU / 4.,
        0.,
        1.,
        2.,
        1.,
        0.,
        0.,
        0.,
        0.,
        0.,
        0.,
        0.,
    ]);
    for _ in 0..1000 {
        o.step()
    }
    let s = o.sample();
    assert_eq!(s[3], 0.);
    assert_eq!(s[21], 0.);
}
#[test]
fn electric_work() {
    let mut o = Orbit::new(&[
        1., 1., 0.5, 1., 0., 1., 1., 1., 0., 0., 0., 0.1, 0., 0.02, 0.,
    ]);
    for _ in 0..5000 {
        o.step()
    }
    assert!(o.sample()[15].abs() < 1e-11)
}
#[test]
fn default_mirror_refinement() {
    let mut p = [
        1.672621926e-27,
        EV,
        1500. * EV,
        40_f64.to_radians(),
        0.,
        0.05,
        3.,
        1.25,
        0.,
        0.,
        0.,
        0.,
        0.,
        0.,
        0.,
    ];
    let dt = Orbit::new(&p).sample()[16];
    let mut turns = vec![];
    for n in [1, 2, 4] {
        p[14] = dt / n as f64;
        let mut o = Orbit::new(&p);
        for _ in 0..n * 3600 {
            o.step()
        }
        turns.push(o.sample()[20]);
    }
    println!("default first turn (T), h h/2 h/4: {turns:?}");
    assert!((turns[0] / turns[2] - 1.).abs() < 0.001);
}
