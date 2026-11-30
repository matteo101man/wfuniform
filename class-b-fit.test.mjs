import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fitMesh, readStudio } from "./garment.js";
import { fittedNeck } from "./collar.js";
import { poseBody } from "./uniform.js";

test("Dressing the female Class B rig preserves both exposed inner forearms", async () => {
  const bytes = await readFile(new URL("./public/studio/female-rig.glb", import.meta.url));
  const mesh = await readStudio(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const body = fitMesh(mesh, [-90, [475, 1712, 221], [0, 856, 0]]);
  body.dressed = fittedNeck(body, "FB");
  const posed = poseBody(body, "FB", { Coat:true, Trousers:true }, 0);
  const drawn = new Set(posed.index);
  const sides = new Set();
  for (const i of body.index) {
    const x = body.position[3*i], y = body.position[3*i+1];
    if (y < 955 || y > 1200 || Math.abs(x) >= 159 || body.armWeights[i] < .9) continue;
    sides.add(Math.sign(x));
    assert.ok(drawn.has(i), "Exposed inner forearm vertex missing");
  }
  assert.equal(sides.size, 2);
});
