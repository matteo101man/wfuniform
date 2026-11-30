import * as T from "three";

const cloth = "#4c4c36",
  taupe = "#807165",
  leather = "#52362a",
  brass = "#ad9052",
  form = "#aba497";
const mat = (color) =>
  new T.MeshStandardMaterial({
    color,
    roughness: color === brass ? 0.38 : 0.92,
    metalness: color === brass ? 0.68 : 0,
    side: T.DoubleSide,
  });
function mesh(parent, geometry, color, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, mat(color));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function oval(p, c, x, y, z, rx, ry, rz) {
  const m = mesh(p, new T.SphereGeometry(1, 40, 32), c, x, y, z);
  m.scale.set(rx, ry, rz);
  return m;
}
export function box(p, c, x, y, z, w, h, d) {
  return mesh(p, new T.BoxGeometry(w, h, d), c, x, y, z);
}
function loft(p, c, rows, power = 1) {
  const points = [],
    indices = [],
    n = 64;
  for (const [y, rx, rz, x = 0, z = 0] of rows)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI,
        u = Math.cos(a),
        v = Math.sin(a);
      points.push(
        x + rx * Math.sign(u) * Math.abs(u) ** power,
        y,
        z + rz * Math.sign(v) * Math.abs(v) ** power
      );
    }
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = j * n + i,
        b = j * n + ((i + 1) % n);
      indices.push(a, a + n, b, b, a + n, b + n);
    }
  for (let i = 1; i < n - 1; i++) {
    const end = (rows.length - 1) * n;
    indices.push(0, i, i + 1, end, end + i + 1, end + i);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return mesh(p, g, c);
}
function panel(p, c, verts, z, thickness = 2) {
  const shape = new T.Shape();
  verts.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  return mesh(
    p,
    new T.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.8,
      bevelSize: 0.8,
      bevelSegments: 2,
    }),
    c,
    0,
    0,
    z
  );
}
export function uniformParts() {
  const parts = Object.fromEntries(
    [
      "Mannequin",
      "Coat",
      "Trousers",
      "Garrison cap",
      "Service cap",
      "Shoes",
    ].map((n) => {
      const g = new T.Group();
      g.name = n;
      return [n, g];
    })
  );
  const body = parts.Mannequin,
    coat = parts.Coat,
    pants = parts.Trousers;
  oval(body, form, 0, 1674, 0, 78, 111, 87);
  oval(body, form, 0, 1555, 0, 53, 75, 55);
  loft(body, form, [
    [860, 136, 85],
    [1030, 149, 83],
    [1300, 180, 95],
    [1450, 191, 90],
    [1510, 111, 74],
    [1540, 54, 49],
  ]);
  for (const s of [-1, 1]) {
    for (const [y, rx, ry, rz, x, z] of [
      [475, 63, 447, 68, 83, 0],
      [75, 58, 60, 120, 83, 33],
      [1195, 40, 282, 44, 205, 0],
      [910, 32, 64, 34, 237, 8],
    ])
      oval(body, form, s * x, y, z, rx, ry, rz);
    loft(
      pants,
      taupe,
      [
        [86, 72, 77, s * 84],
        [112, 74, 76, s * 84],
        [423, 66, 75, s * 81],
        [680, 83, 87, s * 77],
        [855, 90, 90, s * 75],
        [940, 84, 88, s * 72],
      ],
      0.82
    );
    loft(coat, cloth, [
      [967, 48, 57, s * 240],
      [980, 49, 58, s * 239],
      [1190, 58, 70, s * 225],
      [1370, 65, 80, s * 205],
      [1456, 61, 74, s * 188],
      [1493, 36, 51, s * 176],
      [1502, 8, 18, s * 168],
    ]);
  }
  loft(pants, taupe, [
    [828, 145, 89],
    [903, 161, 96],
    [1010, 147, 91],
  ]);
  loft(
    coat,
    cloth,
    [
      [877, 184, 113],
      [892, 186, 114],
      [1000, 177, 111],
      [1095, 155, 106],
      [1210, 160, 114],
      [1334, 184, 123],
      [1438, 195, 113],
      [1480, 187, 98],
      [1513, 102, 83],
      [1523, 69, 71],
    ],
    0.65
  );
  panel(
    coat,
    "#b3a082",
    [
      [-77, 1518],
      [77, 1518],
      [0, 1335],
    ],
    126
  );
  panel(
    coat,
    "#414132",
    [
      [-16, 1505],
      [16, 1505],
      [9, 1483],
      [18, 1424],
      [0, 1385],
      [-18, 1424],
      [-9, 1483],
    ],
    130
  );
  for (const s of [-1, 1]) {
    panel(
      coat,
      "#56553d",
      [
        [s * 72, 1521],
        [s * 120, 1489],
        [s * 100, 1469],
        [s * 134, 1454],
        [s * 8, 1334],
        [s * 47, 1458],
      ],
      130
    );
    for (const [y, w, h, z] of [
      [pad.top, 109, 103, 124],
      [1053, 127, 118, 110],
    ]) {
      const x = s * 95;
      panel(
        coat,
        cloth,
        [
          [x - w / 2, y],
          [x + w / 2, y],
          [x + w / 2 - 3, y - h],
          [x, y - h - 4],
          [x - w / 2 + 3, y - h],
        ],
        z
      );
      panel(
        coat,
        "#57563f",
        [
          [x - w / 2, y],
          [x + w / 2, y],
          [x + w / 2, y - 23],
          [x, y - 32],
          [x - w / 2, y - 23],
        ],
        z + 3
      );
      oval(coat, brass, x, y - 27, z + 9, 6, 6, 3);
    }
  }
  loft(
    coat,
    "#57573e",
    [
      [1093, 160, 111],
      [1124, 160, 112],
    ],
    0.65
  );
  box(coat, brass, 0, 1109, 117, 41, 32, 5);
  box(coat, cloth, 0, 1109, 121, 29, 21, 3);
  for (const [y, z] of [
    [1334, 133],
    [1240, 124],
    [1150, 117],
    [1033, 119],
  ])
    oval(coat, brass, 0, y, z, 9, 9, 4);
  const gc = parts["Garrison cap"];
  loft(
    gc,
    cloth,
    [
      [1732, 74, 87],
      [1741, 83, 99],
      [1776, 74, 105],
      [1803, 40, 93],
      [1819, 5, 64],
    ],
    0.85
  );
  loft(
    gc,
    "#57573d",
    [
      [1734, 80, 94],
      [1770, 81, 99],
      [1782, 75, 94],
    ],
    0.85
  );
  const sc = parts["Service cap"];
  loft(sc, cloth, [
    [1734, 80, 91],
    [1765, 83, 96],
    [1784, 110, 118, 0, 5],
    [1804, 113, 117, 0, 7],
    [1817, 86, 95, 0, 4],
  ]);
  oval(sc, leather, 0, 1744, 81, 88, 7, 59);
  loft(sc, leather, [
    [1747, 81, 94],
    [1759, 82, 96],
  ]);
  oval(sc, brass, 0, 1781, 118, 11, 15, 3);
  for (const side of [-1, 1]) {
    oval(parts.Shoes, leather, side * 85, 48, 34, 58, 45, 136);
    oval(parts.Shoes, "#28231f", side * 85, 17, 34, 60, 12, 139);
  }
  return parts;
}
export const pad = {
  x: 95,
  top: 1330,
  z: 135,
  gap: 3.175,
  width: 34.925,
  height: 9.525,
};
