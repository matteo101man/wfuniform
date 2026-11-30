import { depthAt } from "./garment.js";
export function tie(mesh) {
  const positions = [],
    normals = [],
    indices = [];
  // Width narrows below the knot before the blade disappears under the lapels.
  const rows = [
    [1469, 14],
    [1462, 20],
    [1440, 9],
    [1436, 8],
    [1408, 15],
    [1352, 21],
    [1310, 0],
  ];
  for (const [y, w] of rows) {
    const z = depthAt(mesh, 0, y) ?? 45;
    for (const k of [-1, 0, 1]) {
      positions.push(k * w, y, z + 3 + (1 - Math.abs(k)) * 4);
      normals.push(0.15 * k, 0.08, 0.98);
    }
  }
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < 2; j++) {
      const a = i * 3 + j;
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
    }
  return {
    position: new Float32Array(positions),
    normal: new Float32Array(normals),
    index: new Uint16Array(indices),
  };
}
export function waistBelt(pants) {
  const p = pants.position,
    segments = 48,
    samples = Array.from({ length: segments }, () => []);
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i],
      y = p[i + 1],
      z = p[i + 2];
    if (y < 981 || y > 1011) continue;
    const a = (Math.atan2(x, z) + 2 * Math.PI) % (2 * Math.PI),
      k = Math.round((a / (2 * Math.PI)) * segments) % segments;
    samples[k].push(Math.hypot(x, z));
  }
  const radius = samples.map((a) => (a.length ? Math.max(...a) : null));
  const pts = [],
    norm = [],
    idx = [];
  for (let i = 0; i < segments; i++) {
    const a = (i * 2 * Math.PI) / segments,
      s = Math.sin(a),
      c = Math.cos(a),
      r =
        radius[i] ??
        radius[(i + 1) % segments] ??
        radius[(i + segments - 1) % segments] ??
        120;
    for (const y of [982, 1011]) {
      pts.push((r + 2) * s, y, (r + 2) * c);
      norm.push(s, 0, c);
    }
    const b = i * 2,
      d = (b + 2) % (segments * 2);
    idx.push(b, d, b + 1, d, d + 1, b + 1);
  }
  return {
    position: new Float32Array(pts),
    normal: new Float32Array(norm),
    index: new Uint16Array(idx),
  };
}
