import { serviceStripeDegrees } from "./orientation.js";
export const skills = {
  armyaviator: ["Army Aviator", 63.5],
  flightsurgeon: ["Flight Surgeon", 63.5],
  parachuteriggers: ["Parachute Rigger", 44.45],
  pathfinder: ["Pathfinder", 38.1],
  airassault: ["Air Assault", 38.1],
  parachutist: ["Parachutist", 38.1],
  combatinfantryman: ["Combat Infantryman", 76.2],
  expertinfantryman: ["Expert Infantryman", 76.2],
  combataction: ["Combat Action", 50.8],
  expertfieldmedical: ["Expert Field Medical", 38.1],
  combatmedical: ["Combat Medical", 38.1],
};
export const clasps = {
  rifle: "Rifle",
  pistol: "Pistol",
  grenade: "Grenade",
  mg: "Machine gun",
  carbine: "Carbine",
  mortar: "Mortar",
  bayonet: "Bayonet",
  auto: "Automatic rifle",
};
export const levels = ["Marksman", "Sharpshooter", "Expert"];
export function qualifications(v = {}) {
  const count = (x) => Math.max(0, Math.min(24, Math.trunc(Number(x) || 0)));
  const clasp = Object.hasOwn(clasps, v.clasp) ? v.clasp : "rifle";
  const extra = [
    ...new Set(
      [v.second, v.third].filter((c) => Object.hasOwn(clasps, c) && c !== clasp)
    ),
  ];
  return {
    second: extra[0] || "",
    third: extra[1] || "",
    service: count(v.service),
    braid: v.braid !== false,
    overseas: count(v.overseas),
    skill: Object.hasOwn(skills, v.skill) ? v.skill : "",
    level: levels.includes(v.level) ? v.level : "",
    clasp,
  };
}
const sleeveCache = new WeakMap();
// Intersect the actual fitted sleeve with horizontal planes. Ray hits trace the cuff around its axis.
function sleeve(coat, side) {
  let cached = sleeveCache.get(coat);
  if (!cached) {
    cached = new Map();
    sleeveCache.set(coat, cached);
  }
  if (cached.has(side)) return cached.get(side);
  const p = coat.position,
    tri = coat.index,
    slices = new Map();
  let outer = -Infinity,
    hem = Infinity;
  for (let i = 0; i < p.length; i += 3)
    if (p[i + 1] < 960) outer = Math.max(outer, p[i] * side);
  for (let i = 0; i < p.length; i += 3)
    if (p[i] * side > outer - 25) hem = Math.min(hem, p[i + 1]);
  const heightBuckets = new Map();
  for (let i = 0; i < tri.length; i += 3) {
    const ids = [tri[i] * 3, tri[i + 1] * 3, tri[i + 2] * 3];
    if (ids.every((k) => p[k] * side < 135)) continue;
    const ys = ids.map((k) => Math.floor(p[k + 1] / 10));
    for (let bin = Math.min(...ys); bin <= Math.max(...ys); bin++) {
      if (!heightBuckets.has(bin)) heightBuckets.set(bin, []);
      heightBuckets.get(bin).push(ids);
    }
  }
  function slice(y) {
    if (slices.has(y)) return slices.get(y);
    const segments = [];
    let maxX = -Infinity;
    for (const ids of heightBuckets.get(Math.floor(y / 10)) || []) {
      const hits = [];
      if (ids.every((k) => p[k + 1] > y) || ids.every((k) => p[k + 1] <= y))
        continue;
      for (let j = 0; j < 3; j++) {
        const a = ids[j],
          b = ids[(j + 1) % 3];
        if (p[a + 1] > y === p[b + 1] > y) continue;
        const t = (y - p[a + 1]) / (p[b + 1] - p[a + 1]);
        hits.push([
          (p[a] + t * (p[b] - p[a])) * side,
          p[a + 2] + t * (p[b + 2] - p[a + 2]),
        ]);
      }
      if (hits.length === 2) {
        segments.push(hits);
        maxX = Math.max(maxX, hits[0][0], hits[1][0]);
      }
    }
    const z = segments
      .flat()
      .filter((v) => v[0] > maxX - 24)
      .map((v) => v[1]);
    const center = [maxX - 39, (Math.min(...z) + Math.max(...z)) / 2];
    const result = { center, segments };
    slices.set(y, result);
    return result;
  }
  function point(angle, y, lift) {
    const { center, segments } = slice(y),
      dx = Math.cos(angle),
      dz = Math.sin(angle);
    let best = Infinity;
    for (const [[x, z], [x1, z1]] of segments) {
      const ex = x1 - x,
        ez = z1 - z,
        det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-8) continue;
      const ax = x - center[0],
        az = z - center[1],
        r = (ax * ez - az * ex) / det,
        t = (ax * dz - az * dx) / det;
      if (r > 0 && t >= 0 && t <= 1) best = Math.min(best, r);
    }
    const radius = (Number.isFinite(best) ? best : 39) + lift;
    return [(center[0] + dx * radius) * side, y, center[1] + dz * radius];
  }
  const result = { hem, point };
  cached.set(side, result);
  return result;
}
function band(s, side, key, title, base, width, thickness, slope, lift, color) {
  const position = [],
    normal = [],
    index = [],
    steps = width === null ? 96 : 16;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps,
      angle = width === null ? 2 * Math.PI * u : ((0.5 - u) * width) / 39;
    const y = base + slope * u;
    for (const yy of [y, y + thickness]) {
      position.push(...s.point(angle, yy, lift));
      normal.push(side * Math.cos(angle), 0, Math.sin(angle));
    }
    if (i) {
      const k = i * 2;
      index.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
    }
  }
  return {
    part: "Coat",
    key,
    title,
    axes: [-3 * side, 2, side],
    hem: s.hem,
    mesh: {
      position: Float32Array.from(position),
      normal: Float32Array.from(normal),
      index: Uint16Array.from(index),
    },
    material: { color, rough: 0.92 },
  };
}
export function sleeveDevices(coat, variant, enlisted, q) {
  if (!variant.endsWith("A")) return [];
  const result = [],
    small = variant === "FA",
    thick = (small ? 5 / 32 : 3 / 16) * 25.4,
    border = (small ? 5 / 64 : 3 / 32) * 25.4,
    green = [0.068, 0.066, 0.039],
    tan = [0.42, 0.34, 0.25];
  for (const side of [-1, 1]) {
    if (enlisted && !(side === 1 ? q.service : q.overseas)) continue;
    const s = sleeve(coat, side);
    if (!enlisted && q.braid !== false)
      result.push(
        band(
          s,
          side,
          "officer-braid",
          "Officer sleeve braid",
          s.hem + 76.2,
          null,
          12.7,
          0,
          0.95,
          [0.063, 0.057, 0.035]
        )
      );
    const stripes = side === 1;
    const count = stripes ? (enlisted ? q.service : 0) : q.overseas;
    const length = stripes
        ? small
          ? 31.75
          : 33.3375
        : small
        ? 10.31875
        : 33.3375,
      angle = stripes ? serviceStripeDegrees * Math.PI / 180 : 0;
    const span = length * Math.cos(angle),
      rise = length * Math.sin(angle);
    const key = stripes ? "service-stripes" : "overseas-bars",
      title = stripes ? "Service stripes" : "Overseas bars";
    const first = s.hem + (enlisted ? 101.6 : 76.2 + 12.7 + 6.35);
    for (let i = 0; i < count; i++) {
      const base =
        first + (i * (thick + (stripes ? 3.175 : 1.5875))) / Math.cos(angle);
      result.push(
        band(
          s,
          side,
          key,
          title,
          base - border,
          span + 2 * border,
          thick + 2 * border,
          rise,
          1.05,
          green
        )
      );
      result.push(band(s, side, key, title, base, span, thick, rise, 1.6, tan));
    }
  }
  return result;
}
