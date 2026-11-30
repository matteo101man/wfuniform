import { inchValue } from "./inches.js";
import { mat4, vec3 } from "gl-matrix";
const bounds = new WeakMap();
function box(mesh) {
  if (bounds.has(mesh)) return bounds.get(mesh);
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map((v) => -v),
    p = mesh.position;
  for (let i = 0; i < p.length; i++) {
    const a = i % 3;
    lo[a] = Math.min(lo[a], p[i]);
    hi[a] = Math.max(hi[a], p[i]);
  }
  const result = [lo, hi];
  bounds.set(mesh, result);
  return result;
}
// Test the ray in each draw's local space. The same parameter orders all intersections.
function distance(mesh, o, d, limit, normal) {
  const [lo, hi] = box(mesh);
  let near = 0,
    far = limit;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-12) {
      if (o[a] < lo[a] || o[a] > hi[a]) return limit;
      continue;
    }
    const l = (lo[a] - o[a]) / d[a],
      h = (hi[a] - o[a]) / d[a];
    near = Math.max(near, Math.min(l, h));
    far = Math.min(far, Math.max(l, h));
    if (near > far) return limit;
  }
  const p = mesh.position,
    ix = mesh.index;
  for (let j = 0; j < ix.length; j += 3) {
    const a = ix[j] * 3,
      b = ix[j + 1] * 3,
      c = ix[j + 2] * 3;
    const x = p[b] - p[a],
      y = p[b + 1] - p[a + 1],
      z = p[b + 2] - p[a + 2],
      X = p[c] - p[a],
      Y = p[c + 1] - p[a + 1],
      Z = p[c + 2] - p[a + 2];
    const hx = d[1] * Z - d[2] * Y,
      hy = d[2] * X - d[0] * Z,
      hz = d[0] * Y - d[1] * X,
      det = x * hx + y * hy + z * hz;
    if (Math.abs(det) < 1e-10) continue;
    const ox = o[0] - p[a],
      oy = o[1] - p[a + 1],
      oz = o[2] - p[a + 2],
      u = (ox * hx + oy * hy + oz * hz) / det;
    if (u < 0 || u > 1) continue;
    const qx = oy * z - oz * y,
      qy = oz * x - ox * z,
      qz = ox * y - oy * x,
      v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (X * qx + Y * qy + Z * qz) / det;
    if (t > 0 && t < limit) {
      limit = t;
      const sign = Math.sign(det);
      normal[0] = sign * (y * Z - z * Y);
      normal[1] = sign * (z * X - x * Z);
      normal[2] = sign * (x * Y - y * X);
    }
  }
  return limit;
}
export function pickDraw(stage, x, y) {
  const start = stage.unproject(x, y, -1),
    end = stage.unproject(x, y, 1);
  let limit = 1,
    result = null;
  for (const draw of stage.draws) {
    const mesh = draw.geo?.pickMesh;
    if (!mesh?.index || draw.mode === "lines") continue;
    const inv = draw.model && mat4.invert([], draw.model),
      a = inv ? vec3.transformMat4([], start, inv) : start,
      b = inv ? vec3.transformMat4([], end, inv) : end,
      d = vec3.sub([], b, a);
    const normal = [0, 0, 0],
      t = distance(mesh, a, d, limit, normal);
    if (t >= limit) continue;
    limit = t;
    result = draw.info
      ? {
          geo: draw.geo,
          normal,
          anchor: vec3.scaleAndAdd([], a, d, t),
          ...draw.info,
        }
      : null;
  }
  return result;
}
export function extent(mesh, axes = [1, 2, 3]) {
  const boxes = (Array.isArray(mesh) ? mesh : [mesh]).map(box);
  const l = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b[0][i]))),
    h = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b[1][i])));
  return (
    axes
      .slice(0, 2)
      .map((k) => {
        const a = Math.abs(k) - 1;
        return inchValue(h[a] - l[a]);
      })
      .join(" × ") + " in"
  );
}
