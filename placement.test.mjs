import assert from "node:assert/strict";
import { test } from "node:test";
import { depthAt, tangentMount } from "./garment.js";
import { mountHardware } from "./hardware.js";
const xy = [
  [-300, 700],
  [300, 700],
  [300, 1650],
  [-300, 1650],
];
const cloth = {
  position: Float32Array.from(
    xy.flatMap(([x, y]) => [x, y, 60 + 0.2 * x + 0.04 * (y - 1200)])
  ),
  index: new Uint16Array([0, 1, 2, 0, 2, 3]),
};
const close = (a, b, e = 0.001) =>
  assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
test("A rigid mount follows a sloped fabric face throughout its footprint", () => {
  const f = tangentMount(cloth, 90, 1300, 76.2, 25.4);
  close(f.center[2] - depthAt(cloth, 90, 1300), 0.35);
  close(f.right[2] / f.right[0], 0.2);
  close(Math.hypot(...f.normal), 1);
  assert.equal(tangentMount(cloth, 400, 1300, 10, 5), null);
});
for (const [variant, dy] of [
  ["MA", 3.175],
  ["FA", 3.175],
  ["MB", 6.35],
  ["FB", -50.8],
]) {
  test(variant + " uses its own landmark and physical rack dimensions", () => {
    const left = [92, 1370],
      right = [-95, 1320],
      button = variant === "FB" ? [0, 1335] : [-95, 1290];
    const d = mountHardware(
      cloth,
      [left, right, button],
      variant,
      [2, 0, 4, 1]
    );
    close(d.anchor[1] - left[1], dy);
    const p = d.items[0].mesh.position;
    close(Math.hypot(p[3] - p[0], p[4] - p[1], p[5] - p[2]), 34.925);
    close(Math.hypot(p[6] - p[3], p[7] - p[4], p[8] - p[5]), 9.525);
    assert.deepEqual(
      d.items.filter((x) => x.id != null).map((x) => x.id),
      [0, 1, 2, 4]
    );
    assert.equal(
      mountHardware(cloth, [left, right, button], variant, []).guide,
      undefined
    );
  });
}
import { nameplateMeasurement } from "./hardware.js";
test("Visible plate face centers between independent pocket edges, even with an off-center button", () => {
  const marks = [
    [85, 1330],
    [-90, 1320],
    [-116, 1290],
    [-168, 1319],
    [-40, 1321],
  ];
  const d = mountHardware(cloth, marks, "MA", []);
  const p = d.items[0].mesh.position;
  close((p[0] + p[3] + p[6] + p[9]) / 4, -104);
  close((p[1] + p[4] + p[7] + p[10]) / 4, 1305);
  close(p[4], p[1]);
  close(Math.hypot(p[3] - p[0], p[4] - p[1], p[5] - p[2]), 76.2);
  for (const [mode, length] of [
    ["width", 76.2],
    ["height", 25.4],
  ]) {
    const v = nameplateMeasurement(d.plate, mode).guide.position;
    close(Math.hypot(v[9] - v[6], v[10] - v[7], v[11] - v[8]), length);
  }
});
