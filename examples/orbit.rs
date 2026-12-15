//! Native, deterministic endpoint for checks and bounded scans. One SI configuration per line.
//! Six more arguments after the step count set Ex, Ey, Ez (V/m), Bx, By, Bz (mT) as formulas.
use spm::Orbit;
use std::io::{self, BufRead};
fn main() {
    let steps: u32 = std::env::args()
        .nth(1)
        .expect("pass a step count")
        .parse()
        .unwrap();
    assert!(steps <= 1_000_000);
    let text = std::env::args().skip(2).collect::<Vec<_>>().join("\n");
    for line in io::stdin().lock().lines() {
        let p: Vec<f64> = line
            .unwrap()
            .split(',')
            .map(|v| v.trim().parse().expect("numeric CSV"))
            .collect();
        let mut orbit = if text.is_empty() {
            Orbit::new(&p)
        } else {
            Orbit::with_fields(&p, &text).expect("valid formulas")
        };
        for _ in 0..steps {
            orbit.step()
        }
        println!(
            "{}",
            orbit
                .sample()
                .iter()
                .map(|x| x.to_string())
                .collect::<Vec<_>>()
                .join(",")
        );
    }
}
