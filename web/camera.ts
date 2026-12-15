import { OrthographicCamera, Quaternion, Matrix4, Vector3 } from "three";

// Turns a camera about a target without limits. Drags turn about the axes of the
// screen rather than of the scene, so no direction is special and every
// orientation can be reached. With Shift, or by twisting two fingers, the figure
// turns in the plane of the screen.
export class FreeCamera {
  target = new Vector3();
  private turn = new Quaternion();
  private held = new Map<number, [number, number]>();
  private stop = new AbortController();
  constructor(
    private camera: OrthographicCamera,
    private canvas: HTMLCanvasElement,
    private changed: () => void,
  ) {
    const { signal } = this.stop;
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      f: (e: HTMLElementEventMap[K]) => void,
    ) => canvas.addEventListener(type, f, { signal, passive: false });
    canvas.style.touchAction = "none";
    on("pointerdown", (e) => {
      if (e.button) return;
      canvas.setPointerCapture(e.pointerId);
      this.held.set(e.pointerId, [e.clientX, e.clientY]);
    });
    on("pointermove", (e) => {
      const was = this.held.get(e.pointerId);
      if (!was) return;
      const [gap, angle] = this.spread();
      this.held.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.held.size > 1) {
        const [wide, now] = this.spread();
        this.zoom(wide / gap);
        this.roll(now - angle);
      } else if (e.shiftKey) {
        const box = canvas.getBoundingClientRect(),
          x = box.left + box.width / 2,
          y = box.top + box.height / 2;
        const turn =
          Math.atan2(e.clientY - y, e.clientX - x) -
          Math.atan2(was[1] - y, was[0] - x);
        // Crossing the branch cut of atan2 must not add a whole turn.
        this.roll(Math.atan2(Math.sin(turn), Math.cos(turn)));
      } else this.rotate(e.clientX - was[0], e.clientY - was[1]);
    });
    for (const type of ["pointerup", "pointercancel"] as const)
      on(type, (e) => {
        this.held.delete(e.pointerId);
      });
    on("wheel", (e) => {
      e.preventDefault();
      // A trackpad pinch arrives as a wheel event with ctrlKey and small steps.
      const step = e.deltaMode ? 20 * e.deltaY : e.deltaY;
      this.zoom(Math.exp(-step * (e.ctrlKey ? 0.01 : 0.0015)));
    });
    on("keydown", (e) => {
      const by = {
        ArrowLeft: [-20, 0],
        ArrowRight: [20, 0],
        ArrowUp: [0, -20],
        ArrowDown: [0, 20],
      }[e.key];
      if (!by) return;
      e.preventDefault();
      this.rotate(by[0], by[1]);
    });
  }
  private spread() {
    const [a, b] = [...this.held.values()];
    return a && b
      ? [
          Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])),
          Math.atan2(b[1] - a[1], b[0] - a[0]),
        ]
      : [1, 0];
  }
  private rotate(dx: number, dy: number) {
    const size = Math.hypot(dx, dy);
    if (!size) return;
    // Three quarters of a turn over the height of the figure.
    const k = (1.5 * Math.PI) / Math.max(1, this.canvas.clientHeight);
    this.about(new Vector3(-dy / size, -dx / size, 0), size * k);
  }
  // Turn the figure clockwise on the screen.
  roll(angle: number) {
    this.about(new Vector3(0, 0, 1), angle);
  }
  // The axis is given in the frame of the screen: right, up, toward the viewer.
  private about(axis: Vector3, angle: number) {
    this.turn
      .multiply(new Quaternion().setFromAxisAngle(axis, angle))
      .normalize();
    this.changed();
  }
  // Orientation and zoom, to carry over to a restarted run.
  get pose() {
    return { turn: this.turn.clone(), zoom: this.camera.zoom };
  }
  set pose({ turn, zoom }: { turn: Quaternion; zoom: number }) {
    this.turn.copy(turn);
    this.camera.zoom = zoom;
    this.changed();
  }
  private zoom(by: number) {
    this.camera.zoom = Math.min(1e4, Math.max(0.08, this.camera.zoom * by));
    this.changed();
  }
  // Look from a direction with the given axis upright, at the default zoom.
  look(from: number[], up: number[]) {
    this.turn.setFromRotationMatrix(
      new Matrix4().lookAt(
        new Vector3(...from),
        new Vector3(),
        new Vector3(...up),
      ),
    );
    this.camera.zoom = 1;
    this.changed();
  }
  // Unit vectors to the right and up on the screen.
  screen() {
    return [new Vector3(1, 0, 0), new Vector3(0, 1, 0)].map((v) =>
      v.applyQuaternion(this.turn),
    );
  }
  update() {
    this.camera.quaternion.copy(this.turn);
    this.camera.position
      .set(0, 0, 10)
      .applyQuaternion(this.turn)
      .add(this.target);
  }
  dispose() {
    this.stop.abort();
  }
}
