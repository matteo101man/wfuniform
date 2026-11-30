import { office, ceilingBars } from "./office.js";
import {
  SfEngine,
  parseHdr,
  normalizePanorama,
  ENGINE_QUALITY,
  lookAt,
  perspective,
  multiply,
} from "./sf-engine.js";
import { mat4, vec3 } from "gl-matrix";
export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.engine = new SfEngine(canvas, {
      dprCap: 2,
      quality: { ...ENGINE_QUALITY.desktop, bloom: false },
    });
    this.eye = [121, 1374, 1215];
    this.target = [36, 1340, 105];
    this.draws = [];
    this.office = [];
    this.stamp = 0;
    this.raf = 0;
  }
  async light() {
    const [response,room] = await Promise.all([fetch("./room.hdr"), office(this)]);
    this.office = room;
    if (!response.ok) throw Error("Room unavailable");
    this.engine.setEnvironment(
      normalizePanorama(parseHdr(await response.arrayBuffer()), 0.51, 1.18, 0.92)
    );
  }
  geometry(mesh, prev = {}, version = 0) {
    const attrs = {};
    for (const [key, size] of [
      ["position", 3],
      ["normal", 3],
      ["uv", 2],
      ["index", 1],
    ])
      if (mesh[key]) attrs[key] = { array: mesh[key], size, version };
    prev.pickMesh = mesh;
    if (import.meta.env.DEV) prev.source = mesh;
    return this.engine.syncGeometry(prev, attrs);
  }
  texture(key, image, version = 0, repeat = false) {
    const tex = this.engine.syncTexture(key, image, version, { repeat });
    if (import.meta.env.DEV) tex.source = image;
    return tex;
  }
  view() {
    // Keep the near plane inside the office when orbiting or panning a full-length view.
    for (const [axis, min, max] of [
      [0, -5220, 5220],
      [1, 35, 3740],
      [2, -2100, 3780],
    ])
      this.eye[axis] = Math.max(min, Math.min(max, this.eye[axis]));
    this.proj = perspective(
      (33 * Math.PI) / 180,
      this.canvas.clientWidth / this.canvas.clientHeight,
      10,
      16000
    );
    this.viewMatrix = lookAt(this.eye, this.target, [0, 1, 0]);
    return multiply(this.proj, this.viewMatrix);
  }
  project(p) {
    return vec3.transformMat4([], p, this.view());
  }
  paint() {
    this.engine.resize(this.canvas.clientWidth, this.canvas.clientHeight, 2);
    const now = performance.now();
    let revealing = false;
    for (const draw of this.draws) {
      if (draw.revealStart == null) continue;
      const progress = Math.min(1, (now - draw.revealStart) / 230);
      draw.lineCount = Math.min(draw.geo.count, 2 * Math.ceil(draw.geo.count * progress / 2));
      if (progress < 1) revealing = true;
    }
    this.view();
    return this.engine.render({
      proj: this.proj,
      view: this.viewMatrix,
      eye: this.eye,
      near: 10,
      far: 16000,
      focus: vec3.distance(this.eye, this.target),
      draws: [...this.office, ...this.draws],
      stamp: this.stamp,
      still: !revealing,
      envBasis: new Float32Array([1, 0, 0, 0, 0, 1, 0, -1, 0]),
      env: {
        background: 1,
        exposure: 1,
        backdrop: [0.78, 0.79, 0.73],
        backdropMix: 1,
      },
      lights: {
        spots: [
          {
            position: [500, 1096, -1285],
            direction: [0, -1, 0],
            color: [1, 0.83, 0.65],
            params: [1.55, 0.000009, 0.35, 0.82],
          },
          ...ceilingBars.map(([x,y,z])=>({
            position:[x,y-20,z],
            castsShadow:true,
            direction:[0,-1,0],
            color:[1,0.98,0.91],
            params:[3.3,0.00000015,0.32,0.82],
          })),
        ],
        sun: {
          direction: [-0.77, 0.48, 0.43],
          color: [2.1, 1.91, 1.65],
          shadow: { center: [150, 1400, -530], radius: 2640 },
        },
      },
      floor: null,
      post: {
        bloom: { radius: 0, factor: 0 },
        ssao: { enable: true, radius: 18, bias: 1, intensity: 0.58 },
      },
    });
  }
  frameCamera(target, eye, animate = true) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const offset = vec3.sub([], this.eye, this.target),
      endOffset = vec3.sub([], eye, target);
    if (!animate || reduce || vec3.distance(this.eye, eye) < 1) {
      this.cameraMove = null;
      this.target = target;
      this.eye = eye;
    } else {
      // Interpolate orbit angles along the short arc so framing a pin from behind never cuts through the coat.
      const orbit = (v) => [
        Math.atan2(v[0], v[2]),
        Math.atan2(v[1], Math.hypot(v[0], v[2])),
        vec3.length(v),
      ];
      const from = orbit(offset),
        to = orbit(endOffset);
      to[0] =
        from[0] +
        Math.atan2(Math.sin(to[0] - from[0]), Math.cos(to[0] - from[0]));
      this.cameraMove = {
        start: performance.now(),
        from,
        to,
        origin: this.target.slice(),
        target,
        eye,
      };
    }
    this.request();
  }
  advanceCamera() {
    const m = this.cameraMove;
    if (!m) return;
    const t = Math.min(1, (performance.now() - m.start) / 300);
    if (t >= 1) {
      this.target = m.target;
      this.eye = m.eye;
      this.cameraMove = null;
      return;
    }
    const f = t * t * (3 - 2 * t),
      [yaw, pitch, r] = vec3.lerp([], m.from, m.to, f);
    this.target = vec3.lerp([], m.origin, m.target, f);
    this.eye = vec3.add([], this.target, [
      r * Math.sin(yaw) * Math.cos(pitch),
      r * Math.sin(pitch),
      r * Math.cos(yaw) * Math.cos(pitch),
    ]);
  }
  request(change = false) {
    if (change) {
      this.stamp++;
      this.engine.invalidate();
    }
    if (this.raf) return;
    const frame = () => {
      this.raf = 0;
      this.advanceCamera();
      if (this.paint() && (this.cameraMove || this.engine.samples < 6))
        this.raf = requestAnimationFrame(frame);
      this.overlay?.();
    };
    this.raf = requestAnimationFrame(frame);
  }
  orbit(dx, dy) {
    this.cameraMove = null;
    const v = vec3.sub([], this.eye, this.target),
      r = vec3.length(v),
      yaw = Math.atan2(v[0], v[2]) - dx * 0.007,
      pitch = Math.max(-1.35, Math.min(1.35, Math.asin(v[1] / r) + dy * 0.007));
    this.eye = vec3.add([], this.target, [
      r * Math.sin(yaw) * Math.cos(pitch),
      r * Math.sin(pitch),
      r * Math.cos(yaw) * Math.cos(pitch),
    ]);
    this.request();
  }
  pan(dx, dy) {
    this.cameraMove = null;
    const view = this.viewMatrix,
      k =
        (vec3.distance(this.eye, this.target) * 0.592) /
        this.canvas.clientHeight;
    const delta = [0, 1, 2].map(
      (i) => (-dx * view[i * 4] + dy * view[i * 4 + 1]) * k
    );
    vec3.add(this.eye, this.eye, delta);
    vec3.add(this.target, this.target, delta);
    this.request();
  }
  zoom(k) {
    this.cameraMove = null;
    const v = vec3.sub([], this.eye, this.target),
      d = vec3.length(v);
    vec3.scaleAndAdd(
      this.eye,
      this.target,
      v,
      Math.max(140, Math.min(5300, d * k)) / d
    );
    this.request();
  }
  unproject(x, y, z) {
    return vec3.transformMat4([], [x, y, z], mat4.invert([], this.view()));
  }
}
