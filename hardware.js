import { rackEntries } from "./award-registry.js";
import { vec3 } from "gl-matrix";
import { depthAt, tangentMount } from "./garment.js";
import { byPrecedence } from "./ribbon-order.js";
export const awards = [
  "Army Commendation",
  "Army Achievement",
  "Army Good Conduct",
  "National Defense Service",
  "Army Service",
  "Army Overseas Service",
  "Bronze Star",
  "Purple Heart",
  "Meritorious Service",
];
const artByName = new Map();
for (const [id, entry] of rackEntries) {
  if (!awards[id]) awards[id] = entry.name;
  artByName.set(awards[id], "./award-art/" + entry.uid + ".png");
}
export const ribbonPath = name => artByName.get(name);
export function local(f, x, y, z) {
  const p = f.center.slice();
  vec3.scaleAndAdd(p, p, f.right, x);
  vec3.scaleAndAdd(p, p, f.up, y);
  return vec3.scaleAndAdd(p, p, f.normal, z);
}
export function tile(f, x, y, w, h, t) {
  const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ],
    pos = [],
    normal = [],
    uv = [],
    index = [];
  function quad(points, n) {
    let start = pos.length / 3;
    points.forEach((p) => {
      pos.push(...p);
      normal.push(...n);
    });
    uv.push(0, 1, 1, 1, 1, 0, 0, 0);
    index.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  const front = corners.map(([i, j]) =>
      local(f, x + (i * w) / 2, y + (j * h) / 2, t)
    ),
    back = corners.map(([i, j]) =>
      local(f, x + (i * w) / 2, y + (j * h) / 2, 0)
    );
  quad(front, f.normal);
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    quad(
      [back[k], back[j], front[j], front[k]],
      vec3.normalize(
        [],
        vec3.cross([], vec3.sub([], back[j], back[k]), f.normal)
      )
    );
  }
  return {
    position: new Float32Array(pos),
    normal: new Float32Array(normal),
    uv: new Float32Array(uv),
    index: new Uint16Array(index),
  };
}
export function mountHardware(
  mesh,
  marks,
  variant,
  selected,
  plateLift = 38.1
) {
  const [left, right, button] = marks,
    isFemaleShirt = variant === "FB",
    gap = isFemaleShirt ? 50.8 : variant.endsWith("B") ? 6.35 : 3.175;
  const sign = isFemaleShirt ? -1 : 1,
    rows = Math.ceil(selected.length / 3),
    height = rows * 9.525,
    width = Math.min(selected.length, 3) * 34.925;
  const x = isFemaleShirt ? Math.abs(right[0]) : left[0],
    edgeY = left[1] + sign * gap,
    cy = edgeY + (sign * height) / 2,
    items = [];
  const face = tangentMount(
    mesh,
    x,
    cy,
    Math.max(width, 10),
    Math.max(height, 6)
  );
  if (face && rows) {
    // Keep the regulated vertical projection at the reference edge while preserving physical bar size.
    face.center[1] = edgeY + ((sign * height) / 2) * face.up[1];
    [...selected]
      .sort(byPrecedence)
      .forEach((id, i) => {
        const topCount = selected.length - 3 * (rows - 1);
        const row = i < topCount ? 0 : 1 + Math.floor((i - topCount) / 3);
        const col = row === 0 ? i : (i - topCount) % 3;
        const count = row === 0 ? topCount : 3;
        items.push({
          key: "ribbon" + id,
          mesh: tile(
            face,
            (col - (count - 1) / 2) * 34.925,
            ((rows - 1) / 2 - row) * 9.525,
            34.925,
            9.525,
            2.2
          ),
          id,
        });
      });
  }
  const bounds =
    !isFemaleShirt && marks.length >= 5
      ? [marks[3][0], marks[4][0]].sort((a, b) => a - b)
      : null;
  const midX = bounds ? (bounds[0] + bounds[1]) / 2 : right[0];
  const plate = tangentMount(
    mesh,
    midX,
    isFemaleShirt ? button[1] + plateLift : (right[1] + button[1]) / 2,
    76.2,
    25.4
  );
  if (plate) {
    // Center the visible face on the datum, accounting for plate thickness along its normal.
    plate.center[2] +=
      (1.8 * (plate.normal[0] ** 2 + plate.normal[1] ** 2)) / plate.normal[2];
    plate.center[0] -= 1.8 * plate.normal[0];
    plate.center[1] -= 1.8 * plate.normal[1];
    items.push({ key: "nameplate", mesh: tile(plate, 0, 0, 76.2, 25.4, 1.8) });
  }
  if (!face || !rows) return { items, plate, bounds };
  const origin = [
      left[0],
      left[1],
      depthAt(mesh, left[0], left[1]) ?? face.center[2],
    ],
    end = local(face, 0, (-sign * height) / 2, 2.2),
    dx = width / 2 + 12;
  const p = [x + dx, origin[1], Math.max(origin[2], end[2]) + 4],
    q = [p[0], edgeY, p[2]];
  const lines = [...origin, ...p, ...p, ...q, ...q, ...end];
  for (const [a, dir] of [
    [p, -sign],
    [q, sign],
  ])
    for (const side of [-1, 1])
      lines.push(...a, a[0] + side * 1.6, a[1] + dir * 3.2, a[2]);
  return {
    items,
    plate,
    bounds,
    anchor: q,
    guide: { position: new Float32Array(lines) },
    label: isFemaleShirt ? "2 in" : variant.endsWith("A") ? "⅛ in" : "¼ in",
  };
}
export function nameCanvas(text) {
  const c = document.createElement("canvas");
  c.width = 600;
  c.height = 200;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#b3a28f";
  ctx.fillRect(0, 0, 600, 200);
  ctx.fillStyle = "#49382f";
  ctx.fillRect(5, 5, 590, 190);
  ctx.fillStyle = "#c5b7a5";
  ctx.font = "bold 102px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const ref = ctx.measureText("H");
  ctx.font = "bold " + (102 * 75) / ref.actualBoundingBoxAscent + "px Arial";
  const str = text.toUpperCase(),
    metrics = ctx.measureText(str);
  ctx.fillText(
    str,
    300,
    100 +
      (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
    570
  );
  return c;
}

export function nameplateMeasurement(frame, dimension) {
  if (!frame) return {};
  const horizontal = dimension === "width",
    half = horizontal ? 38.1 : 12.7;
  const point = (along, offset) =>
    horizontal
      ? local(frame, along, -12.7 - offset, 2.2)
      : local(frame, 38.1 + offset, along, 2.2);
  const start = point(-half, 7),
    end = point(half, 7),
    lines = [
      ...point(-half, 0),
      ...start,
      ...start,
      ...end,
      ...end,
      ...point(half, 0),
    ];
  for (const side of [-1, 1])
    for (const offset of [-1, 1])
      lines.push(
        ...point(side * half, 7),
        ...point(side * (half - 3), 7 + offset * 1.4)
      );
  return {
    anchor: point(0, 7),
    label: horizontal ? "3 in" : "1 in",
    guide: { position: Float32Array.from(lines) },
  };
}
