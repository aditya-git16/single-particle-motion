import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import init, { Orbit } from "../web/pkg/spm.js";
const wasm = await init({
  module_or_path: readFileSync("web/pkg/spm_bg.wasm"),
});
const inputs = [];
for (const method of [0, 1, 2])
  for (const r of [1, 3]) {
    inputs.push([
      1.672621926e-27,
      1.602176634e-19,
      1.602176634e-16,
      0.7,
      0.2,
      0.05,
      r,
      1.25,
      0,
      0,
      0,
      r === 1 ? 1500 : 0,
      0,
      0,
      5e-9,
      method,
      0,
    ]);
  }
const result = execFileSync(
  "cargo",
  ["run", "--quiet", "--offline", "--example", "orbit", "--", "2000"],
  { input: inputs.map((x) => x.join(",")).join("\n") },
)
  .toString()
  .trim()
  .split("\n");
let worst = 0;
inputs.forEach((p, i) => {
  const o = new Orbit(Float64Array.from(p));
  for (let j = 0; j < 2000; j++) o.step();
  o.sample().forEach((x, k) => {
    const y = +result[i].split(",")[k];
    if (Number.isNaN(x) && Number.isNaN(y)) return;
    const v =
      Math.abs(x - y) /
      Math.max(1e-25, Math.abs(y), [15, 10, 20].includes(k) ? 1 : 0);
    assert(v < 1e-8, "native mismatch " + [i, k, x, y]);
    worst = Math.max(worst, v);
  });
  o.free();
});
console.log("6 endpoint checks, worst scaled difference", worst);
// Formula fields that use every kind of node: products, powers, functions and time.
const formulas = [
  "800*sin(2*pi*0.1*t)*exp(-x^2)",
  "0",
  "20*tanh(y)",
  "-5*x*z/(1 + r^2)^1.5",
  "0",
  "50*(1 + 0.2*cos(3*x)*sech(y))",
];
const launch = [...inputs[0], 0, 0, 0];
const native = execFileSync(
  "cargo",
  [
    "run",
    "--quiet",
    "--offline",
    "--example",
    "orbit",
    "--",
    "2000",
    ...formulas,
  ],
  { input: launch.join(",") },
)
  .toString()
  .trim()
  .split(",")
  .map(Number);
const wave = Orbit.formulas(Float64Array.from(launch), formulas.join("\n"));
for (let j = 0; j < 2000; j++) wave.step();
const gap = Math.max(
  ...Array.from(wave.sample(), (x, k) =>
    Number.isNaN(x) && Number.isNaN(native[k])
      ? 0
      : Math.abs(x - native[k]) / Math.max(1, Math.abs(native[k])),
  ),
);
wave.free();
assert(gap < 1e-8, "native formula mismatch " + gap);
console.log("formula endpoint, worst scaled difference", gap);
const pages = wasm.memory.buffer.byteLength;
for (let i = 0; i < 250; i++) {
  const o = new Orbit(Float64Array.from(inputs[0]));
  for (let j = 0; j < 4000; j++) {
    o.step();
    if (j % 4 === 0) o.sample();
  }
  o.free();
}
console.log("1M steps: WASM bytes", pages, wasm.memory.buffer.byteLength);
assert(wasm.memory.buffer.byteLength <= pages + 65536);
