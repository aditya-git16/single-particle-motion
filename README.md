# Single Particle Motion

An interactive simulation of a charged particle in electric and magnetic fields. It runs entirely in the browser.

**Live:** https://aditya-git16.github.io/single-particle-motion/

![Single Particle Motion](docs/screenshot.png)

## Features

- Eleven scenarios: magnetic mirror, gyration, E × B, force, grad-B and curvature drifts, polarization drift, time-varying B, finite Larmor radius and uniform E
- Your own fields as formulas, such as `Bz = 50*(1 + 0.2*cos(t))`
- A theory page for each scenario, with live comparison against the simulation
- Rust solver compiled to WebAssembly, with Boris, RK4 and forward Euler integrators

## Run locally

Needs Node 22+ and Rust.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.108 --locked --root "$PWD/target"
npm ci
npm run dev
```

Tests: `cargo test` and, with the dev server running, `npm run smoke`. Physics, checks and limitations are in [PHYSICS.md](PHYSICS.md).

## Licence

MIT. Built with AI assistance. Third-party licences are in [licenses.txt](public/licenses.txt).
