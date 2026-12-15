# Single Particle Motion: physics and verification

## Model and units

One classical point particle, no collisions, radiation, collective fields, material walls or relativistic dynamics. Right-handed Cartesian coordinates, SI inside Rust. The initial and evolving equations are

    dx/dt = v
    dv/dt = (q/m)(E + v × B)
    K₀ [J] = K₀ [eV] × 1.602176634 × 10⁻¹⁹
    v₀ = √(2K₀/m) [cos α b + sin α (cos φ u + sin φ b × u)]

Field direction b is the local unit B. State::launch uses u = normalized ŷ × b (use x̂ × b near ±ŷ), so phase zero is +x for B along +z. UI degrees become radians by π/180. At zero field use +z as a launch convention, suppress field-relative diagnostics and advance ballistically. Negative charge reverses gyration. Reject launch speeds ≥0.1c. Stop on the first step reaching that limit, including numerical blowup. Inspect the terminal sample as a cutoff, not a valid continuation. At 0.1c relativistic corrections are already of order 0.5% in γ.

The browser converts mT to T and ns to s. Frequency f = ω/(2π), ω = |q|B/m in rad/s, period 1/f, local ρ = v⊥/ω in m. The transverse projection is |v × b|, parallel velocity is signed v·b. K∥,⊥ = mv∥,⊥²/2. μ = K⊥/B has units J/T. In electric fields lab-frame transverse velocity includes drift. The energy residual is [K − K₀ − q E·(x − x₀)] / K₀ because magnetic force does no work and E is constant.

## Prescribed fields — Field::at

- Uniform B = B₀ ẑ. For E = 0 the transverse velocity rotates with signed rate −qB₀/m and the orbit is a circle translated at v∥. For nonzero B the constant transverse particular solution satisfies E⊥ + vᴅ × B = 0, giving vᴅ = E × B/B². Ez adds parallel acceleration. The crossed preset starts with Ez = 0.
- Mirror B = B₀(−axz, −ayz, 1 + az²), a = (Rₘ − 1)/L². Divergence is B₀(−az − az + 2az) = 0 everywhere. Curl B = aB₀(y, −x, 0). Magnetostatically this requires a distributed azimuthal current Jφ = −aB₀r/μ₀. It is an idealized field inside a finite axial domain, not a vacuum coil solution or self-consistent equilibrium.
- For cylindrical radius r, dr/dz = Br/Bz gives r(z) = r(0)/√(1+az²). The viewport draws these field lines, plus reference end disks at ±L. The disk radii and number of lines are visual choices. There is no radial boundary. All runs start inside the end planes. Only the mirror stops at the first step with |z| ≥ L, without interpolating the crossing. No velocity is reversed by the boundary.
- Conserving K and approximately conserving μ gives K∥ = K − μB, so the predicted turn is Bᵢ/sin² αᵢ. For the maximum |B| along the launch field line at the ends, sin² α꜀ = Bᵢ/Bmax. At the axial minimum α꜀ = asin(1/√Rₘ). The loss bands cover both parallel directions. At α = 0 or π no finite adiabatic turning field exists. The approximation assumes slow spatial variation over gyration and along the orbit. The guiding centre can sample a different line. Use ρ√a as a curvature-scale indicator near the minimum, where a local B/|∇B| diverges. It is not a universal adiabaticity criterion.
- Near the axis K∥ = K − μB₀(1 + az²) is a harmonic oscillator, so the adiabatic bounce period is T_b = 2π/√(2μB₀a/m), independent of amplitude, with z_turn² = (K/(μB₀) − 1)/a. The Theory view compares it with the engine only when reflection is predicted. It neglects the guiding-centre offset from the axis.
- Gradient field B = B₀[1 + ½ tanh(2gx)] ẑ is positive, bounded and divergence-free since ∂z Bz = 0. It requires Jy = −∂xBz/μ₀. Gradient force −μ∇B gives leading drift F × B/(qB²), hence vy = μ ∂xB/(qB). Compare at launch for small ρ |∂xB| / B and small variation across the whole orbit. For flat local gradients this ratio can miss adjacent sharp variation. Uniform and gradient magnetic field lines, and the electric field lines of the crossed-field scene, are straight parallel lines. Their spacing does not encode strength, for B or for E. The grad-B view shades each line by the cube of B/B₀ at its position as a visual cue only. The camera advances in steps from the guiding centre averaged over the last gyroperiod. The ∇B arrow and the field arrows mark direction, not magnitude.

## Formula fields — formula.rs, Orbit::with_fields

The curved, force, oscillating E, time-varying B, non-uniform E and uniform E scenarios and Custom fields evaluate E(x, t) and B(x, t) from formulas. Units are m and µs in, V/m and mT out, converted to SI in Source::fields. A uniform mechanical force F adds F/m to the acceleration.

- Curvature: B = B₀R꜀ φ̂/R around an axis through x = −R꜀. It is free of divergence and curl off the axis, so the curvature always comes with a gradient. The leading drift is v = m(v∥² + v⊥²/2)/(qBR) along −y for q > 0.
- Force: v = F × B/(qB²). The default 1,500 eV/m is about 10¹⁰ times the weight of a proton and has no physical source.
- Polarization: E = E₀ sin ωt x̂. v_p = (m/qB²) dE/dt. The guiding centre traces an ellipse with half-widths mE₀/(qB²) and E₀/(ωB). The exact linear response is larger by 1/(1 − ω²/ω꜀²). The field of the displacement current is ignored.
- Time-varying B: B = B₀[1 + ½(B₁/B₀ − 1)(1 − cos ωt)] with the induced E = (Ḃ/2)(y, −x, 0), which satisfies Faraday's law exactly. μ and r²B are adiabatic invariants.
- Non-uniform E: E = E₀ cos(kx) x̂. To first order in E₀ the drift is −(E₀/B) cos(kx꜀) J₀(kρ), or 1 − k²ρ²/4 to second order in kρ.
- Custom: any formulas. The interface tests ∇·B = 0 and ∇ × E = −∂B/∂t by central differences at twelve points and times near the launch, with a 1% threshold. This can miss a local violation. Sources are not checked.

Local drifts in the diagnostics are E × B, F × B, (μ/qB²) B × ∇B, (mv∥²/qB²) B × κ and (m/qB²) ∂E⊥/∂t at the guiding centre, from central differences. Finite Larmor radius, convective and resonant terms are omitted.

The automatic step for formulas comes from up to ten trial runs of 2,400 Boris steps. It satisfies ωh ≤ 0.08 at the strongest field met, the E and length bounds below, and a change of at most 4% of peak in either field per step. A field that strengthens later is not anticipated, though the ωh warning still applies. The run stops with code 4 where a field is undefined.

Work in these scenarios is the trapezoidal sum of qE·v at step ends. With the midpoint field the Boris update satisfies ΔK = qE·Δx identically, so that choice would test nothing. The residual therefore includes an O(h²) quadrature error.

Field lines are traced by fourth-order Runge–Kutta at the current time. Shade follows the square root of relative strength and pales with distance from the viewer. In Custom fields the seeds are spaced to cover the view evenly, so line density there does not represent field strength. A traced line continues through a null, where its arrows reverse, and is cut where it bends faster than the tracing step resolves.

## Time advance — State::integrate and Orbit::step

State is synchronized at integer times. Drift half a step to x*, then push velocity with E and B at x* and the midpoint time. For h = Δt, k = qh/(2m), the Boris-B update is

    v− = vₙ + kE
    t = k B(x*)                 s = 2t / (1 + t·t)
    v′ = v− + v− × t
    vₙ₊₁ = v− + v′ × s + kE
    xₙ₊₁ = x* + (h/2)vₙ₊₁

Only the internal position is staggered. The Cayley rotation preserves speed in pure B, with angle magnitude 2 atan(ωh/2) rather than ωh. This gives O(h²) accumulated phase error. Forward Euler evaluates both derivatives at the old state and grows transverse energy by 1 + (ωh)² per step in uniform B. Classical RK4 uses four coupled evaluations including position-dependent fields, fourth-order globally for smooth solutions. Its imaginary-axis stability interval ends at |ωh| = √8. Stability alone is insufficient for accurate phase.

Automatic h is fixed at launch. Take the minimum of 0.08/Ω, 0.02L/(v₀√Rₘ), 0.01/(|g|v₀), and 0.02v₀/(|q/m| |E|), excluding infinite bounds. Ω uses the largest of launch, axial end and applicable grad-B upper-bound frequencies. The length bound also limits ballistic steps. These are resolution heuristics, not rigorous error bounds. Off-axis fields can exceed the initial estimate. Manual h bypasses them. A warning appears for ωh > 0.3. Large steps can alias turns or overshoot boundaries. No method is swapped or repaired during comparison.

The browser integrates whole steps from elapsed visible time with fractional credit and bounded work per frame. The 1× playback target is two launch gyroperiods per wall second (one L transit at zero B), capped at 24,000 steps/s before speed scaling. Slower machines may lag. Diagnostics sample every max(1, floor(1× steps/s ÷ 200)) steps plus the live endpoint. History holds at most 6,000 regularly sampled rows and an endpoint. React refreshes about 15 times/s, independently of the fixed h. The default launch preview advances actual steps. Stop after 100 million steps.

## Measurement and limitations

Orbit::step brackets local parallel velocity sign changes and linearly interpolates time and |B|. The first reversal defines the measured turn. Equal-direction reversals give a full bounce period. Near a grazing orbit small fluctuations may cause spurious counts. A finite observation window proves no permanent trapping.

The browser estimates frequency and mean drift from time and transverse displacement between increasing crossings of a launch velocity component. It chooses the component with larger initial transverse acceleration. It interpolates crossings, without supplying an analytical period. Measured radius uses half the largest transverse distance from launch for a resolved circle. Samples, phase coverage, coarse steps and unstable methods limit these estimates. Wrapped uniform-field phase error compares atan2(vy,vx) against the signed analytical phase modulo 2π. It does not count missed turns. The green trace estimates x + (v − vᴅ) × b / (qB/m), a leading local approximation only. The drift arrow points along the transverse displacement of that estimate since launch, averaged over a gyroperiod. The non-mirror camera advances in steps set by the same average. Magnification changes the camera alone.

## Verification record

Commands and deterministic inputs are in README.md and tests/. No measured data or random seeds are involved. Thresholds are embedded in the tests. The first run used Rust 1.92 on Apple Silicon, Chrome, and the same Rust source compiled to WASM.

- At ωh = 0.001, one radian of rotation has relative phase tolerance 10⁻⁷ from the Boris angle expansion (≈8.33 × 10⁻⁸). Unit-radius, speed and parallel displacement tolerances are 10⁻¹² for 1,000 f64 steps. Both rotation signs are checked.
- Halving h at 64 and 128 steps per period must reduce velocity error by factors 3.95–4.05 for Boris and 15.9–16.1 for RK4, consistent with orders two and four. Launch equality, Euler growth, zero/weak fields, symmetric equatorial launch and electric work balance have separate checks.
- Centered differences with displacement 10⁻⁵ bound mirror divergence by 10⁻⁹ in the test units, allowing subtraction roundoff for this quadratic field. Crossed drift over 2,048 steps per period must agree within 10⁻⁶ m/s, allowing phase truncation. The weak-gradient test uses a 1% asymptotic tolerance for both charge signs.
- In the Rₘ = 4 small-orbit case (v/ΩL = 0.01), peak |μ/μ₀ − 1| must stay below 1% and energy residual below 10⁻¹¹. The launch at 15° escaped, peak μ deviation 0.112%. At 50° there were two reversals, peak deviation 0.0495% and first turn 1.70381 T, within 1% of the adiabatic estimate.
- Default 1,500 eV proton at 40° and 50 mT, Rₘ = 3, L = 1.25 m. First-turn fields for h, h/2, h/4 were 0.11814890, 0.11814981 and 0.11815004 T (refinement tolerance 0.1%). The adiabatic prediction 0.12101 T exceeds the resolved result by about 2.37% of prediction. Step refinement alone does not explain this discrepancy. No specific cause or novelty is established.
- Adiabatic bounce period against the WASM engine, default mirror and proton at 40° pitch. Measured over predicted was 0.98763 at 1,500 eV, 0.99941 at 100 eV and 0.99994 at 10 eV. The ratio tends to 1 as the gyroradius shrinks. This was a one-off check and is not in the test suite.
- Formula engine: crossed and gradient fields written as formulas match the analytic path to 10⁻⁹ over 5,000 steps. With a time-dependent force the observed orders are two for Boris and four for RK4.
- Formula scenarios in tests/formulas.rs, measured over theory. Curvature drift 0.99992 at ρ/R = 0.009 (tolerance 1%), both charge signs. Force drift within 0.1% for three charges. Steady-ramp polarization drift 1 − 2.4 × 10⁻⁴ at 800 steps per turn, with the error falling by 16 when h is divided by four. Threefold compression changes μ by 6 × 10⁻⁵ and r²B by 2 × 10⁻⁶. Non-uniform E gives 0.81566 against J₀ = 0.81594. Resonant gain 0.9987 of qE₀t/2m. Canonical toroidal momentum in the tokamak field is conserved to 6 × 10⁻⁷ over eight reversals of v∥.
- At the default 1,500 eV launch in the curved field, the drift is 0.64% below leading-order theory. The turn-averaged μ exceeds its instantaneous launch value by 3%, falling as (ρ/R)² at zero gyrophase and as ρ/R at 90°, while successive turns agree to about 0.002%. Comparisons therefore use turn averages at both ends, with the velocity taken in the frame of the E × B and force drifts.
- The dipole, wave and cusp examples have not been compared with a quantitative prediction.
- Six native/WASM comparisons cover all methods with and without a mirror at 2,000 steps. Scaled difference threshold 10⁻⁸ allows target math differences and cancellation near zero. Observed worst difference was zero. Tests are implementation checks and numerical verification only. No experimental validation.

## References

- F. F. Chen, [Single-Particle Motions](https://link.springer.com/chapter/10.1007/978-3-319-22309-4_2), chapter 2 of _Introduction to Plasma Physics and Controlled Fusion_, 3rd ed. Listed for further reading. The formulas here were derived independently and not checked against the text.
- Richard Fitzpatrick, University of Texas at Austin, [Motion in Uniform Fields](https://farside.ph.utexas.edu/teaching/plasma/Plasma/node15.html), [Magnetic Drifts](https://farside.ph.utexas.edu/teaching/plasma/Plasmahtml/node19.html) and [Magnetic Mirrors](https://farside.ph.utexas.edu/teaching/plasma/Plasmahtml/node23.html).
- S. Zenitani and T. Umeda, [On the Boris solver in particle-in-cell simulation](https://arxiv.org/abs/1809.04378), Boris rotation and phase accuracy.
- [NIST CODATA 2022 constants](https://physics.nist.gov/cuu/pdf/all.pdf), rounded particle masses and charge.
