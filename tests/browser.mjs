import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await b.newPage({ viewport: { width: 1440, height: 935 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") {
      errors.push(m.text());
      console.error(m.text());
    }
  });
  await page.goto(process.env.URL || "http://localhost:5173");
  const click = (t) =>
    page.getByRole("button", { name: t, exact: true }).click();
  const choose = async (name, value) => {
    if (name !== "Scenario")
      return page.getByLabel(name, { exact: true }).selectOption(String(value));
    await page.getByRole("button", { name: /^Scenario: / }).click();
    await page.locator(`[data-scene="${value}"]`).click();
  };
  const shot = (name) => page.screenshot({ path: "target/" + name + ".png" });
  await click("Pause");
  await shot("orbit");
  await click("Theory");
  console.log("Mirror", await page.locator(".comparison tbody").innerText());
  await click("Return to simulation");
  await click("Restart");
  await click("Single step");
  assert.match(await page.locator(".transport").innerText(), /1 steps?/);
  await choose("Scenario", 1);
  await choose("Playback speed", 4);
  for (const i of [1, 2, 3]) {
    if (i > 1) await choose("Scenario", i);
    await page.waitForTimeout(660);
    await click("Pause");
    await shot("run" + i);
    await click("Theory");
    const values = await page.locator(".comparison tbody").innerText();
    console.log("scene", i, values);
    assert(!values.includes("NaN"));
    // Relative difference in percent, at full precision.
    const error = Number(
      await page
        .locator(".comparison [data-value]")
        .nth(i === 2 ? 1 : 0)
        .getAttribute("data-value"),
    );
    assert(
      error < [0, 0.12, 0.2, 2][i],
      "unexpected comparison error " + error,
    );
    await click("Return to simulation");
  }
  await click("Follow particle");
  for (const axis of "xyz") await click("View along " + axis);
  await click("Reset camera");
  const axes = page.getByRole("button", { name: "Show axes", exact: true });
  for (const state of ["false", "true"]) {
    await axes.click();
    assert.equal(await axes.getAttribute("aria-pressed"), state);
  }
  // Lines of E are drawn only where there is an electric field.
  const pixels = () =>
    page.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      return document.querySelector("canvas").toDataURL();
    });
  const electric = page.getByRole("button", {
    name: "Electric field lines",
    exact: true,
  });
  assert.equal(await electric.count(), 0);
  await choose("Scenario", 2);
  await click("Pause");
  const drawn = await pixels();
  await electric.click();
  assert.notEqual(await pixels(), drawn);
  await electric.click();
  assert.equal(await pixels(), drawn);
  // The Layers menu stays open while in use and closes on a press elsewhere.
  const menu = page.locator("details.menu"),
    summary = menu.locator("summary");
  const opened = () => menu.evaluate((el) => el.open);
  await summary.click();
  await menu.getByLabel("Floor grid").click();
  await menu.getByLabel("Floor grid").click();
  assert(await opened());
  await page.locator("canvas").click({ position: { x: 300, y: 500 } });
  assert(!(await opened()));
  await summary.click();
  assert(await opened());
  await summary.click();
  assert(!(await opened()));
  await summary.click();
  await page.keyboard.press("Escape");
  assert(!(await opened()));
  // Each formula scenario against its theory, as a relative difference in percent.
  const limits = {
    4: [2, 1],
    5: [0.5],
    6: [4, 4],
    7: [1, 1],
    8: [2],
    9: [1e-6],
  };
  for (const [i, allowed] of Object.entries(limits)) {
    await choose("Scenario", i);
    await choose("Playback speed", 5);
    await page.waitForTimeout(1500);
    await click("Pause");
    await shot("run" + i);
    await click("Theory");
    console.log(
      "scene",
      i,
      await page.locator(".comparison tbody").innerText(),
    );
    for (const [j, most] of allowed.entries()) {
      const error = Number(
        await page
          .locator(".comparison [data-value]")
          .nth(j)
          .getAttribute("data-value"),
      );
      assert(error < most, `scene ${i} row ${j} differs by ${error}%`);
    }
    await page
      .locator(".katex-error")
      .count()
      .then((n) => assert.equal(n, 0));
    await click("Return to simulation");
  }
  // The view glides. Its speed may not jump between frames, and no line, axis or
  // label may appear at once, which would show as a spike between two pictures.
  if (!process.env.URL) {
    const glide = await page.evaluate(async () => {
      const { Run, preset, choices, examples } = await import("/web/model.ts"),
        { scene, layers } = await import("/web/scene.ts");
      const cases = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => [
        choices[i],
        preset(i),
      ]);
      cases.push(["Custom fields", preset(10)]);
      cases.push([examples[3][0], { ...preset(10), ...examples[3][2] }]);
      const show = {
        ...layers,
        Trajectory: false,
        "Velocity v": false,
        "Magnetic field B": false,
        "Electric field E": false,
        "Force F": false,
      };
      const out = [];
      for (const [name, config] of cases) {
        const run = new Run(config),
          canvas = document.createElement("canvas");
        canvas.style.cssText = "position:fixed;width:893px;height:548px";
        document.body.append(canvas);
        const view = scene(canvas, run);
        const small = document.createElement("canvas");
        [small.width, small.height] = [446, 274];
        const ctx = small.getContext("2d", { willReadFrequently: true });
        const scale = 548 / 1.75 / run.size;
        let spot = view.middle(),
          speed = null,
          jolt = 0,
          old = null;
        const changes = [];
        for (let k = 0; k < 420; k++) {
          run.advance(Math.max(1, Math.round(run.rate / 60)));
          const next = view.middle(),
            now = next.map((v, i) => (v - spot[i]) * scale);
          if (speed)
            jolt = Math.max(
              jolt,
              Math.hypot(...now.map((v, i) => v - speed[i])),
            );
          [spot, speed] = [next, now];
          await new Promise(requestAnimationFrame);
          view.draw(show, 2200, false);
          ctx.fillStyle = "white";
          ctx.fillRect(0, 0, 446, 274);
          ctx.drawImage(canvas, 0, 0, 446, 274);
          const data = ctx.getImageData(0, 0, 446, 274).data;
          if (old) {
            let sum = 0;
            for (let i = 0; i < data.length; i++)
              sum += Math.abs(data[i] - old[i]);
            changes.push(sum / data.length);
          }
          old = data;
        }
        view.dispose();
        canvas.remove();
        const sorted = changes.slice(60).sort((a, b) => a - b);
        out.push({
          name,
          jolt,
          usual: sorted[sorted.length >> 1],
          spike: sorted.at(-1),
        });
      }
      return out;
    });
    for (const { name, jolt, usual, spike } of glide) {
      console.log(
        `${name}: jolt ${jolt.toFixed(2)} px, picture change usual ${usual.toFixed(2)}, largest ${spike.toFixed(2)}`,
      );
      assert(jolt < 1.5, name + " view jolts");
      assert(spike < 2 * usual + 0.5, name + " picture jumps");
    }
  }
  // The plot folds away and leaves its height to the figure.
  const tall = () => page.locator("canvas").evaluate((el) => el.clientHeight);
  // It starts folded away.
  const taller = await tall();
  assert.equal(await page.locator(".plots .plot").count(), 0);
  await click("Show plot");
  assert((await tall()) < taller - 150);
  await click("Hide plot");
  assert.equal(await tall(), taller);
  await click("Show plot");
  // The launch velocity can be typed. It starts the run exactly, whatever the
  // direction of B, and the energy, pitch and gyrophase follow it.
  const launched = async () => {
    await click("Restart");
    const file = page.waitForEvent("download");
    await click("Export CSV");
    const { readFileSync } = await import("node:fs");
    const row = readFileSync(await (await file).path(), "utf8")
      .split("\n")
      .find((line) => /^0(\.0*)?(e[+-]?\d+)?,/.test(line));
    return row.split(",").slice(4, 7).map(Number);
  };
  const setting = (name) =>
    page.getByLabel(name, { exact: true }).inputValue().then(Number);
  for (const i of [0, 1, 4, 7, 9, 10]) {
    await choose("Scenario", i);
    await click("Pause");
    const wanted = [120, -90, 260];
    // The order keeps the speed inside its range throughout.
    for (const k of [2, 0, 1, 2, 0]) {
      const box = page.getByLabel(`Initial velocity ${"xyz"[k]} value`);
      await box.fill(String(wanted[k]));
      await box.press("Enter");
    }
    const v = await launched();
    v.forEach((x, k) =>
      assert(Math.abs(x / 1000 - wanted[k]) < 1e-6, `scene ${i}: ${v}`),
    );
    assert(Math.abs((await setting("Kinetic energy")) - 472) < 11);
    if (i !== 4) {
      const pitch = (Math.atan2(150, 260) * 180) / Math.PI;
      assert(Math.abs((await setting("Pitch angle")) - pitch) < 0.6);
    }
  }
  // Turning B keeps the velocity, and an impossible speed is refused.
  const by = page.getByLabel("By formula", { exact: true });
  await by.fill("80");
  await by.press("Enter");
  (await launched()).forEach((x, k) =>
    assert(Math.abs(x / 1000 - [120, -90, 260][k]) < 1e-6),
  );
  const vx = page.getByLabel("Initial velocity x value");
  await vx.fill("5000");
  await vx.press("Enter");
  await page.getByText(/speed of this particle must lie between/).waitFor();
  assert.equal(await vx.inputValue(), "120");
  // Any scenario becomes formulas with the same orbit.
  await choose("Scenario", 7);
  await click("Pause");
  const position = async () => {
    await click("Restart");
    for (let i = 0; i < 20; i++) await click("Single step");
    const file = page.waitForEvent("download");
    await click("Export CSV");
    const { readFileSync } = await import("node:fs");
    const row = readFileSync(await (await file).path(), "utf8")
      .split("\n")
      .at(-1);
    return row.split(",").slice(1, 7).map(Number);
  };
  const original = await position();
  await click("Edit these fields as formulas");
  await click("Pause");
  assert.deepEqual(await position(), original);
  // Formula editing: feedback while typing, refusal, and a Faraday warning.
  const box = (name) => page.getByLabel(name + " formula", { exact: true });
  await box("Bz").fill("50*(1 +");
  await page.getByText("The formula is incomplete. Not applied.").waitFor();
  await box("Bz").press("Escape");
  await box("Ex").fill("0");
  await box("Ex").press("Enter");
  await page.getByText(/do not belong together/).waitFor();
  await box("Bx").fill("10*x");
  await box("Bx").press("Enter");
  await page.getByText(/this B cannot exist/).waitFor();
  await box("Bx").fill("1/0");
  await box("Bx").press("Enter");
  await page.getByRole("alert").waitFor();
  for (let i = 1; i <= 5; i++) {
    await choose("Example", i);
    await page.waitForTimeout(2500);
    if (i < 5) assert.equal(await page.locator(".warnings li").count(), 0);
    await click("Pause");
    await shot("example" + i);
    await click("Theory");
    assert.equal(await page.locator(".katex-error").count(), 0);
    if (i === 1) await page.screenshot({ path: "target/custom-theory.png" });
    await click("Return to simulation");
  }
  // A shared link restores the formulas.
  await click("Share configuration");
  const custom = await page.getByLabel("Configuration URL").inputValue();
  await click("Close");
  const formula = await box("Bz").inputValue();
  await page.goto("about:blank");
  await page.goto(custom);
  await click("Pause");
  assert.equal(await box("Bz").inputValue(), formula);
  // The camera turns freely about the axes of the screen. The module is checked
  // directly, since a picture of an axisymmetric field hides a locked axis.
  if (!process.env.URL) {
    const turned = await page.evaluate(async () => {
      const { FreeCamera } = await import("/web/camera.ts");
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:fixed;width:400px;height:300px";
      document.body.append(canvas);
      const camera = new FreeCamera({ zoom: 1 }, canvas, () => {});
      // Scene z on the screen: right, up, toward the viewer.
      const z = () => {
        const [right, up] = camera.screen();
        return [right.z, up.z, right.clone().cross(up).z];
      };
      // One full turn is 4/3 of the height, or 20 steps of 20 px.
      const press = (key, n) => {
        for (let i = 0; i < n; i++)
          canvas.dispatchEvent(new KeyboardEvent("keydown", { key }));
        return z();
      };
      camera.look([1, 0, 0], [0, 0, 1]);
      const out = {
        start: z(),
        over: press("ArrowDown", 5),
        side: press("ArrowRight", 5),
        round: press("ArrowRight", 20),
      };
      camera.look([1, 0, 0], [0, 0, 1]);
      camera.roll(Math.PI / 2);
      out.roll = z();
      camera.dispose();
      canvas.remove();
      return out;
    });
    const near = (a, b) =>
      assert(
        a.every((v, i) => Math.abs(v - b[i]) < 1e-9),
        JSON.stringify(turned),
      );
    near(turned.start, [0, 1, 0]);
    near(turned.over, [0, 0, 1]);
    near(turned.side, [1, 0, 0]);
    near(turned.round, [1, 0, 0]);
    near(turned.roll, [1, 0, 0]);
  }
  // Four drags of a third of the height are one full turn, with no stop. The
  // height is chosen so that a third of it is a whole number of pixels.
  await page.setViewportSize({ width: 1440, height: 938 });
  await click("Reset camera");
  const third =
    (await page.locator("canvas").evaluate((el) => el.clientHeight)) / 3;
  assert.equal(third % 1, 0);
  const upright = await pixels();
  const area = await page.locator("canvas").boundingBox();
  for (let i = 1; i <= 4; i++) {
    await page.mouse.move(area.x + 400, area.y + 100);
    await page.mouse.down();
    await page.mouse.move(area.x + 400, area.y + 100 + third);
    await page.mouse.up();
    if (i < 4) assert.notEqual(await pixels(), upright);
  }
  assert((await pixels()) === upright, "a full turn must restore the picture");
  await click("Roll the view by 90°");
  assert.notEqual(await pixels(), upright);
  await shot("turned");
  // A theory page has an address, survives a reload, and Back leaves it.
  await click("Theory");
  assert.match(page.url(), /#theory\/custom-fields$/);
  await page.goBack();
  await page.locator("canvas").waitFor();
  assert.equal(await box("Bz").inputValue(), formula);
  const names = [];
  for (let i = 0; i < 11; i++) {
    await page.getByRole("button", { name: /^Scenario: / }).click();
    await page.locator(".sheet a").nth(i).click();
    const title = await page.locator(".manuscript h1").innerText();
    await page.reload();
    assert.equal(await page.locator(".manuscript h1").innerText(), title);
    assert.equal(await page.locator(".facts").count(), 2);
    names.push(title);
  }
  assert.equal(new Set(names).size, 11);
  await page.goto("about:blank");
  await page.goto(custom);
  await click("Pause");
  const grid = page.getByRole("button", { name: "Show 3D grid", exact: true });
  const bare = await pixels();
  await grid.click();
  assert.notEqual(await pixels(), bare);
  await shot("grid");
  await grid.click();
  // In a drift scene x stays upright while a sideways drag turns the view.
  await choose("Scenario", 3);
  await click("Pause");
  await page.mouse.move(700, 350);
  await page.mouse.down();
  await page.mouse.move(850, 350, { steps: 6 });
  await page.mouse.up();
  await shot("drift-dragged");
  await choose("Scenario", 1);
  await click("Pause");
  await page.getByText("Advanced", { exact: true }).click();
  await choose("Integrator", 1);
  await click("Single step");
  await click("Single step");
  await click("Share configuration");
  const link = await page.getByLabel("Configuration URL").inputValue();
  await click("Close");
  await page.goto("about:blank");
  await page.goto(link);
  await click("Pause");
  assert.equal(await page.getByLabel("Integrator").inputValue(), "1");
  await choose("Scenario", 0);
  await click("Pause");
  // A new page starts with the plot folded.
  await click("Show plot");
  for (let i = 0; i < 10; i++) {
    await choose("Plot", i);
  }
  const download = page.waitForEvent("download");
  await click("Export CSV");
  await (await download).saveAs("target/axis.csv");
  await choose("Plot", 0);
  await click("Expand plot");
  await click("Expand plot");
  await click("Fullscreen");
  await page.waitForFunction(() => !!document.fullscreenElement);
  await click("Fullscreen");
  await page.goto("about:blank");
  await page.goto(link.split("#")[0]);
  await click("Pause");
  for (const width of [1080, 915, 768, 390]) {
    await page.setViewportSize({ width, height: 840 });
    await page.waitForTimeout(150);
    await page.screenshot({
      path: "target/screen" + width + ".png",
      fullPage: true,
    });
    const fits = () =>
      page.evaluate(() => document.body.scrollWidth <= innerWidth);
    assert(await fits());
    await page.getByRole("button", { name: /^Scenario: / }).click();
    assert(await fits());
    await page.locator('.sheet a[href$="time-varying-magnetic-field"]').click();
    assert(await fits());
    await page.goBack();
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await choose("Scenario", 0);
  await page.getByLabel("Pitch angle", { exact: true }).press("Home");
  await page.getByText(/Escaped at/).waitFor();
  await choose("Scenario", 1);
  await page.getByLabel("Field strength", { exact: true }).press("Home");
  await page.getByText(/B = 0/).waitFor();
  // An out-of-range entry is refused in place and the old value restored.
  const entry = page.getByLabel("Kinetic energy energy value");
  await entry.fill("9999");
  await entry.press("Enter");
  await page.getByRole("alert").waitFor();
  assert.equal(await entry.inputValue(), "1500");
  await choose("Scenario", 0);
  await click("Trajectory");
  await click("Trajectory");
  await click("Magnetic field lines");
  await click("Magnetic field lines");
  await page.mouse.move(620, 330);
  await page.mouse.down();
  await page.mouse.move(702, 435, { steps: 6 });
  await page.mouse.up();
  await page.mouse.wheel(0, 120);
  await click("Reset camera");
  await choose("Playback speed", 5);
  const cdp = await page.context().newCDPSession(page);
  async function heap() {
    await cdp.send("HeapProfiler.collectGarbage");
    return (await cdp.send("Runtime.getHeapUsage")).usedSize;
  }
  await page.waitForTimeout(3600);
  const before = await heap();
  const fps = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const start = performance.now();
        let n = 0;
        const tick = (t) => {
          n++;
          if (t - start < 3200) requestAnimationFrame(tick);
          else resolve((1000 * n) / (t - start));
        };
        requestAnimationFrame(tick);
      }),
  );
  const after = await heap();
  console.log("Frame callbacks/s", fps, "post-GC JS bytes", before, after);
  assert(after < before + 5e6);
  await click("Pause");
  const d2 = page.waitForEvent("download");
  await click("Export CSV");
  const { readFileSync } = await import("node:fs");
  const csv = readFileSync(await (await d2).path(), "utf8")
    .trim()
    .split("\n");
  assert(csv.length <= 6002 && csv.length > 5000);
  console.log("bounded history", csv.length - 1);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
