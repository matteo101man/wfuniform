import { vec3 } from "gl-matrix";

// A sewn envelope cap in worn form. Angles start at the front seam, toward wearer-left.
// GL-PD-19020B, sections 3.5, 3.10.5 and table III describe the flat garment.
export function garrisonCap(female) {
  const rx = female ? 84 : 70,
    rz = female ? 86 : 86;
  const base = female ? 1614 : 1668,
    cz = female ? -28 : 16;
  const position = [],
    normal = [],
    uv = [],
    index = [];
  const tau = 2 * Math.PI,
    n = 160;
  const bottom = (a) => base + 12 * Math.cos(a);
  const curtainHeight = (a) => (2.375 + 0.25 * (1 - Math.cos(a))) * 25.4;
  const crownHeight = (a) => 98 - 18 * Math.cos(a) ** 2 + 7 * Math.cos(a);
  function side(a, h, offset = 0) {
    const t = Math.max(0, Math.min(1, h / crownHeight(a)));
    const xRad =
      rx *
      (1 - 0.18 * Math.max(0, Math.cos(a)) ** 2) *
      (1 - 0.11 * t - 0.73 * t ** 3.7);
    const zRad = rz * (1 - 0.055 * t - 0.12 * t ** 4);
    return [
      (xRad + offset) * Math.sin(a),
      bottom(a) + h,
      cz + (zRad + offset) * Math.cos(a),
    ];
  }
  // Normals use local derivatives, including at either edge of a stitched panel.
  function panel(u0, u1, columns, rows, sample, flip = false, stripe = 0) {
    const first = position.length / 3;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        const u = u0 + ((u1 - u0) * i) / columns,
          v = j / rows,
          p = sample(u, v);
        const du = vec3.sub([], sample(u + 0.0001, v), sample(u - 0.0001, v));
        const dv = vec3.sub(
          [],
          sample(u, Math.min(1, v + 0.001)),
          sample(u, Math.max(0, v - 0.001))
        );
        const norm = vec3.normalize([], vec3.cross([], du, dv));
        if (flip) vec3.negate(norm, norm);
        position.push(...p);
        normal.push(...norm);
        uv.push(i / columns, (stripe + 0.02 + 0.96 * v) / 4);
        if (i && j) {
          const k = first + j * (columns + 1) + i;
          const tri = [
            k - columns - 2,
            k - columns - 1,
            k,
            k - columns - 2,
            k,
            k - 1,
          ];
          index.push(...(flip ? tri.reverse() : tri));
        }
      }
  }
  panel(0, tau, n, 24, (a, v) => side(a, crownHeight(a) * v));
  // Narrow top gusset with two raised joining seams and an inset lengthwise dart.
  panel(-1, 1, 90, 14, (z, v) => {
    const w = Math.sqrt(Math.max(0, 1 - z * z)),
      s = v * 2 - 1;
    const a = Math.acos(Math.min(1, Math.max(-1, z))),
      top = side(a, crownHeight(a));
    return [
      s * side(a, crownHeight(a))[0],
      top[1] - 5.8 * w * (1 - Math.abs(s)) ** 1.35,
      top[2],
    ];
  });
  // Each top gusset seam follows the crown from front to back.
  for (const sign of [-1, 1])
    panel(
      0,
      Math.PI,
      88,
      6,
      (a, v) => {
        const p = side(sign * a, crownHeight(a)),
          b = tau * v;
        return [p[0] + 0.65 * Math.cos(b), p[1] + 0.65 * Math.sin(b), p[2]];
      },
      sign < 0,
      2
    );
  // Wrap the curtain across the front toward the wearer's right. Its sloped outer end
  // exposes the crown seam on that side and leaves the left insignia panel uninterrupted.
  const end = tau + 1.12;
  function edge(a) {
    const t = Math.min(1, Math.max(0, (end - a) / 1.12));
    return Math.max(1, curtainHeight(-a) * (t * (2 - t)));
  }
  const wrap = (a, v) =>
    side(-a, edge(a) * v, 1.3 + 1.4 * v + 1.1 * Math.max(0, (a - tau) / 1.12));
  panel(0.01, end, n + 28, 12, wrap, true, 1);
  // Sewn cord edge, with a rounded cross-section in the same green fabric.
  panel(
    0.01,
    end,
    n + 28,
    8,
    (a, v) => {
      const p = wrap(a, 1),
        b = v * tau,
        rad = 0.9;
      return [
        p[0] - rad * Math.sin(a) * Math.cos(b),
        p[1] + rad * Math.sin(b),
        p[2] + rad * Math.cos(a) * Math.cos(b),
      ];
    },
    true,
    2
  );
  panel(0, tau, n, 4, (a, v) => side(a, 25.4 * v, -1), true, 3);
  panel(0, tau, n, 2, (a, v) => side(a, 0, -1 + 2.3 * v), false, 1);
  // Measure along the curved left curtain, which is the fabric surface the device pins to.
  function frameAt(station) {
    let previous = side(0, curtainHeight(0) / 2, 2),
      distance = 0,
      datum = previous,
      angle = 0;
    for (let i = 1; i <= n * 4; i++) {
      const a = (i * tau) / (n * 8),
        p = side(a, curtainHeight(a) / 2, 2),
        ds = vec3.distance(p, previous);
      if (distance + ds >= station) {
        const t = (station - distance) / ds;
        datum = vec3.lerp([], previous, p, t);
        angle = ((i - 1 + t) * tau) / (n * 8);
        break;
      }
      distance += ds;
      previous = p;
    }
    const h = curtainHeight(angle) / 2;
    const tangent = vec3.sub(
      [],
      side(angle + 0.002, h, 2),
      side(angle - 0.002, h, 2)
    );
    const rise = vec3.sub([], side(angle, h + 1, 2), side(angle, h - 1, 2));
    const out = vec3.normalize([], vec3.cross([], tangent, rise));
    const right = vec3.normalize([], vec3.cross([], [0, 1, 0], out));
    const up = vec3.cross([], out, right);
    const project = (p) => [-p[2], p[1], p[0]];
    const frame = {
      center: project(vec3.scaleAndAdd([], datum, out, 0.9)),
      right: project(right),
      up: project(up),
      normal: project(out),
    };
    return { x: -datum[2], y: datum[1], frame };
  }
  const curtainDatum = frameAt(25.4);
  curtainDatum.guidePath = Array.from({ length: 17 }, (_, i) => {
    const c = frameAt((25.4 * i) / 16).frame.center;
    return [c[2], c[1], -c[0]];
  });
  curtainDatum.starFrames = Array.from(
    { length: 4 },
    (_, i) => frameAt(25.4 + 18.12 * i).frame
  );
  return {
    file: "garrison-cloth",
    position: Float32Array.from(position),
    normal: Float32Array.from(normal),
    index: Uint32Array.from(index),
    uv: Float32Array.from(uv),
    curtainDatum,
  };
}
