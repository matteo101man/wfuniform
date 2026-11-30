import { inchLabel } from "./inches.js";
import { vec3 } from "gl-matrix";

// Mesh coordinates and guide coordinates are both millimetres in garment space.
export function deviceGuide(items, axes) {
  const axis = Math.abs(axes[1]) - 1,
    across = Math.abs(axes[0]) - 1,
    out = Math.abs(axes[2]) - 1;
  let low,
    high,
    edge = -Infinity,
    face = -Infinity;
  for (const item of items) {
    const p = item.mesh.position;
    for (let i = 0; i < p.length; i += 3) {
      if (!low || p[i + axis] < low[axis])
        low = Array.from(p.subarray(i, i + 3));
      if (!high || p[i + axis] > high[axis])
        high = Array.from(p.subarray(i, i + 3));
      edge = Math.max(edge, Math.sign(axes[0]) * p[i + across]);
      face = Math.max(face, Math.sign(axes[2]) * p[i + out]);
    }
  }
  if (!low || high[axis] - low[axis] < 0.1) return null;
  const a = low.slice(),
    b = high.slice(),
    points = [];
  a[across] = b[across] = (edge + 7) * Math.sign(axes[0]);
  a[out] = b[out] = (face + 2) * Math.sign(axes[2]);
  points.push(...low, ...a, ...high, ...b, ...a, ...b);
  const head = Math.min(2.3, (b[axis] - a[axis]) / 4);
  for (const [tip, sign] of [
    [a, 1],
    [b, -1],
  ])
    for (const side of [-1, 1]) {
      const tail = tip.slice();
      tail[axis] += sign * head;
      tail[across] += side * head * 0.55;
      points.push(...tip, ...tail);
    }
  const normal = [0, 0, 0];
  normal[out] = Math.sign(axes[2]);
  return {
    low,
    high,
    guide: { position: Float32Array.from(points) },
    anchor: vec3.lerp([], a, b, 0.5),
    normal,
    label: inchLabel(high[axis] - low[axis]),
  };
}

export function deviceEntries(items) {
  const groups = new Map();
  for (const item of items) {
    const { part, key, axes = [1, 2, 3] } = item;
    const side =
      part === "Coat" && !item.single
        ? item.mesh.position[0] > 0
          ? "left"
          : "right"
        : "";
    const id = [part, key, side].join("/");
    if (!groups.has(id))
      groups.set(id, {
        id,
        part,
        axes,
        title: [
          part === "Coat" ? "" : part,
          item.title || key.replaceAll("-", " "),
          side,
        ]
          .filter(Boolean)
          .join(", "),
        items: [],
      });
    groups.get(id).items.push(item);
  }
  return [...groups.values()]
    .map((g) => {
      const { items, ...rest } = g;
      return { ...rest, key: items[0].key, ...deviceGuide(items, g.axes) };
    })
    .filter((g) => g.guide);
}

// Project between existing garment landmarks and hardware edges along one world axis.
export function datumGuide(id, title, start, end, axis, offset) {
  const a = end.map((x, i) => x + offset[i]),
    b = a.slice();
  a[axis] = start[axis];
  b[axis] = end[axis];
  const span = Math.abs(b[axis] - a[axis]);
  if (span < 0.05) return null;
  const points = [...start, ...a, ...a, ...b, ...b, ...end],
    wing = axis === 0 ? 1 : 0;
  const size = Math.min(2.3, span / 3);
  for (const [tip, other] of [
    [a, b],
    [b, a],
  ])
    for (const side of [-1, 1]) {
      const tail = tip.slice();
      tail[axis] += Math.sign(other[axis] - tip[axis]) * size;
      tail[wing] += side * size * 0.55;
      points.push(...tip, ...tail);
    }
  return {
    id,
    title,
    part: "Coat",
    guide: { position: Float32Array.from(points) },
    anchor: vec3.lerp([], a, b, 0.5),
    label: inchLabel(span),
  };
}
