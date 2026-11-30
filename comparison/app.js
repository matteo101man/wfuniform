import { loadStudio } from "./studio.js";
import "./style.css";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { uniformParts, box, pad } from "./model.js";

const el = (id) => document.getElementById(id),
  stage = el("stage");
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
stage.append(renderer.domElement);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(33, 1, 1, 15000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.minDistance = 140;
controls.maxDistance = 4700;
controls.maxPolarAngle = Math.PI * 0.94;
scene.add(new T.HemisphereLight(0xffffff, 0xa4a49a, 2.1));
const light = new T.DirectionalLight(0xfff3d8, 2.3);
light.position.set(-600, 2000, 900);
scene.add(light);
const parts = uniformParts();
scene.add(...Object.values(parts));
const floor = new T.GridHelper(4800, 48, 0xaeb7ab, 0xc4c9bf);
scene.add(floor);
const rack = new T.Group(),
  plate = new T.Group();
scene.add(rack, plate);
const names = [
  "Army Commendation",
  "Army Achievement",
  "Army Good Conduct",
  "National Defense Service",
  "Army Service",
  "Army Overseas Service",
];
const ids = names.map((n) => n.toLowerCase().replaceAll(" ", "_"));
const maps = ids.map((id) => {
  const tex = new T.TextureLoader().load(
    "./ribbons/" + id + "_ribbon.png",
    draw
  );
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
});
let studioCoat = false;
let platePoint = new T.Vector3(-95, pad.top - 10.5, 138);
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem("wfu-profile")) || {};
} catch {}
const state = {
  awards: Array.isArray(saved.awards)
    ? [
        ...new Set(
          saved.awards.filter(
            (i) => Number.isInteger(i) && i >= 0 && i < names.length
          )
        ),
      ]
    : [0, 1, 2],
  cap: ["Garrison cap", "Service cap", "Uncovered"].includes(saved.cap)
    ? saved.cap
    : "Garrison cap",
  surname:
    typeof saved.surname === "string" ? saved.surname.slice(0, 20) : "GARZA",
  measure: saved.measure !== false,
  hidden: Array.isArray(saved.hidden)
    ? saved.hidden.filter((n) => n in parts)
    : [],
  landmarks:
    Array.isArray(saved.landmarks) &&
    saved.landmarks.length === 3 &&
    saved.landmarks.every(
      (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)
    )
      ? saved.landmarks
      : undefined,
};
function save() {
  try {
    localStorage.setItem("wfu-profile", JSON.stringify(state));
  } catch {}
}
function clear(group) {
  for (const m of [...group.children]) {
    m.geometry.dispose();
    m.material.dispose();
    group.remove(m);
  }
}
const labelCanvas = document.createElement("canvas");
labelCanvas.width = 768;
labelCanvas.height = 256;
const plateMap = new T.CanvasTexture(labelCanvas);
plateMap.colorSpace = T.SRGBColorSpace;
function updatePlate() {
  clear(plate);
  const ctx = labelCanvas.getContext("2d");
  ctx.fillStyle = "#48372e";
  ctx.fillRect(0, 0, 768, 256);
  ctx.strokeStyle = "#b4a489";
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 760, 248);
  ctx.fillStyle = "#cfc0a7";
  ctx.font = "600 96px sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText(state.surname.toUpperCase(), 384, 128, 710);
  plateMap.needsUpdate = true;
  if (studioCoat)
    platePoint.z =
      Math.max(
        ...[-33, 0, 33].map((dx) => surface(platePoint.x + dx, platePoint.y))
      ) + 2;
  const face = box(
    plate,
    "#ffffff",
    platePoint.x,
    platePoint.y,
    platePoint.z,
    76.2,
    25.4,
    2
  );
  face.material.map = plateMap;
}
const guide = new T.Group();
scene.add(guide);
let anchor = new T.Vector3();
function updateRack() {
  clear(rack);
  clear(guide);
  const list = [...new Set(state.awards)].sort((a, b) => a - b);
  if (studioCoat)
    pad.z =
      Math.max(
        ...[-1, 0, 1].map((n) =>
          surface(
            pad.x + n * Math.min(3, list.length) * pad.width * 0.48,
            pad.top + pad.gap + pad.height * 0.5
          )
        )
      ) + 3;
  const topCount = list.length > 3 ? list.length - 3 : 0;
  list.forEach((id, i) => {
    const upper = i < topCount,
      idx = upper ? i : i - topCount,
      count = upper ? topCount : list.length - topCount;
    const m = box(
      rack,
      "#ffffff",
      pad.x + (idx - (count - 1) / 2) * pad.width,
      pad.top + pad.gap + (upper ? 1.5 : 0.5) * pad.height,
      pad.z,
      pad.width,
      pad.height,
      4
    );
    m.material.map = maps[id];
  });
  const edge = pad.x + (Math.min(3, list.length) * pad.width) / 2,
    x = edge + 11,
    z = pad.z + 3;
  // Dimension is measured in the pocket's local front plane. Witness lines extend to a single vertical arrow.
  const start = new T.Vector3(x, pad.top, z),
    end = start.clone().add(new T.Vector3(0, pad.gap, 0));
  anchor = end.clone();
  const lines = [
    start,
    end,
    new T.Vector3(edge, pad.top, z),
    start,
    new T.Vector3(edge, end.y, z),
    end,
  ];
  for (const [tip, dir] of [
    [start, -1],
    [end, 1],
  ]) {
    lines.push(tip, tip.clone().add(new T.Vector3(0, dir * 12, 0)));
    for (const side of [-1, 1])
      lines.push(tip, tip.clone().add(new T.Vector3(side * 1.8, dir * 3.8, 0)));
  }
  const marker = new T.LineSegments(
    new T.BufferGeometry().setFromPoints(lines),
    new T.LineBasicMaterial({ color: 0xf9cd53 })
  );
  guide.add(marker);
  guide.visible = state.measure && list.length > 0 && parts.Coat.visible;
}
const axes = [
  new T.Vector3(1, 0, 0),
  new T.Vector3(0, 1, 0),
  new T.Vector3(0, 0, 1),
];
function draw() {
  axes.forEach((a, i) => {
    const dir = a.clone().applyQuaternion(camera.quaternion.clone().invert());
    const node = el("axis").children[i];
    node.style.transform =
      "translate(" + dir.x * 18 + "px," + -dir.y * 18 + "px)";
    node.style.opacity = 0.55 + (0.45 * (dir.z + 1)) / 2;
  });
  renderer.render(scene, camera);
  const p = anchor.clone().project(camera);
  const label = el("label");
  label.hidden =
    !guide.visible ||
    p.z > 1 ||
    p.z < -1 ||
    Math.abs(p.x) > 1 ||
    Math.abs(p.y) > 1 ||
    camera.position.z < pad.z;
  label.style.left = ((p.x + 1) * stage.clientWidth) / 2 + 4 + "px";
  label.style.top = ((1 - p.y) * stage.clientHeight) / 2 - 18 + "px";
}
function focus(full) {
  controls.target.set(full ? 0 : 36, full ? 875 : 1340, full ? 0 : 105);
  camera.position
    .copy(controls.target)
    .add(
      full
        ? new T.Vector3(500, 185, 3990)
        : new T.Vector3(121, 34, Math.max(1110, 600 / camera.aspect))
    );
  controls.update();
  el("frame").textContent = full ? "Chest view" : "Full view";
}
function trimMannequin() {
  for (const m of parts.Mannequin.children)
    m.traverse((obj) => {
      if (!obj.isMesh) return;
      for (const material of [].concat(obj.material)) {
        if (material.userData.fitMask) continue;
        material.userData.fitMask = true;
        material.onBeforeCompile = (shader) => {
          shader.uniforms.coatShown = {
            get value() {
              return parts.Coat.visible ? 1 : 0;
            },
          };
          shader.uniforms.shoesShown = {
            get value() {
              return parts.Shoes.visible ? 1 : 0;
            },
          };
          shader.uniforms.pantsShown = {
            get value() {
              return parts.Trousers.visible ? 1 : 0;
            },
          };
          shader.vertexShader =
            "varying vec3 fitWorld;\n" +
            shader.vertexShader.replace(
              "#include <project_vertex>",
              "#include <project_vertex>\nfitWorld=(modelMatrix*vec4(transformed,1.)).xyz;"
            );
          shader.fragmentShader =
            "varying vec3 fitWorld; uniform float coatShown; uniform float pantsShown; uniform float shoesShown;\n" +
            shader.fragmentShader.replace(
              "#include <clipping_planes_fragment>",
              "#include <clipping_planes_fragment>\nif(shoesShown>.5 && fitWorld.y<94.)discard; if(coatShown>.5 && (fitWorld.y<1515. || (fitWorld.y<1555. && abs(fitWorld.x)>40.)) && fitWorld.y>850. && (abs(fitWorld.x)<192. || fitWorld.y>960.))discard; if(pantsShown>.5 && fitWorld.y<1010. && fitWorld.y>95. && abs(fitWorld.x)<190.)discard;"
            );
        };
        material.needsUpdate = true;
      }
    });
}
function sync() {
  trimMannequin();
  for (const [name, obj] of Object.entries(parts))
    obj.visible = name.includes("cap")
      ? name === state.cap
      : !state.hidden.includes(name);
  rack.visible = plate.visible = parts.Coat.visible;
  updateRack();
  updatePlate();
  save();
  draw();
}
function check(parent, title, on, change) {
  const row = document.createElement("label");
  row.className = "check";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = on;
  input.onchange = () => {
    change(input.checked);
    sync();
  };
  row.append(input);
  if (parent === el("awards")) {
    const img = new Image();
    img.src = "./ribbons/" + ids[names.indexOf(title)] + "_ribbon.png";
    img.alt = "";
    img.className = "swatch";
    row.append(img);
  }
  row.append(title);
  parent.append(row);
}
names.forEach((n, i) =>
  check(el("awards"), n, state.awards.includes(i), (on) => {
    state.awards = state.awards.filter((v) => v !== i);
    if (on) state.awards.push(i);
  })
);
for (const name of ["Mannequin", "Coat", "Trousers", "Shoes"])
  check(el("layers"), name, !state.hidden.includes(name), (on) => {
    state.hidden = state.hidden.filter((v) => v !== name);
    if (!on) state.hidden.push(name);
  });
el("cap").value = state.cap;
el("cap").onchange = (e) => {
  state.cap = e.target.value;
  sync();
  focus(true);
};
el("surname").value = state.surname;
el("surname").oninput = (e) => {
  state.surname = e.target.value;
  sync();
};
el("measure").checked = state.measure;
el("measure").onchange = (e) => {
  state.measure = e.target.checked;
  sync();
};
for (const mode of ["orbit", "pan"])
  el(mode).onclick = () => {
    const pan = mode === "pan";
    controls.mouseButtons.LEFT = pan ? T.MOUSE.PAN : T.MOUSE.ROTATE;
    controls.touches.ONE = pan ? T.TOUCH.PAN : T.TOUCH.ROTATE;
    for (const id of ["pan", "orbit"])
      el(id).setAttribute("aria-pressed", String(id === mode));
  };
for (const [id, k] of [
  ["near", 0.75],
  ["far", 1.33],
])
  el(id).onclick = () => {
    camera.position.sub(controls.target).multiplyScalar(k).add(controls.target);
    controls.update();
  };
el("rackView").onclick = () => {
  controls.target.set(pad.x, pad.top + 5, pad.z);
  camera.position
    .copy(controls.target)
    .add(new T.Vector3(40, 14, Math.max(335, 245 / camera.aspect)));
  controls.update();
  el("frame").textContent = "Full view";
};
el("axis").onclick = () => focus(false);
el("frame").onclick = () => focus(el("frame").textContent === "Full view");
function size() {
  const { clientWidth: w, clientHeight: h } = stage;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  draw();
}
controls.addEventListener("change", draw);
size();
focus(false);
sync();
new ResizeObserver(size).observe(stage);

const ray = new T.Raycaster();
function surface(x, y) {
  ray.set(new T.Vector3(x, y, 600), new T.Vector3(0, 0, -1));
  return ray.intersectObject(parts.Coat, true)[0]?.point.z ?? 125;
}
function applyLandmarks(l) {
  pad.x = l[0][0];
  pad.top = l[0][1];
  pad.z = surface(pad.x, pad.top + pad.gap) + 3;
  platePoint.set(l[1][0], (l[1][1] + l[2][1]) / 2, 0);
  platePoint.z = surface(platePoint.x, platePoint.y) + 3;
}
const prompts = [
  "Tap the middle of the left pocket top",
  "Tap the middle of the right pocket top",
  "Tap the top of the right flap button",
];
let picks = null;
el("calibrate").onclick = () => {
  if (picks) {
    picks = null;
    controls.enabled = true;
    el("prompt").textContent = "";
    el("calibrate").textContent = "Set pocket landmarks";
    return;
  }
  focus(false);
  picks = [];
  controls.enabled = false;
  el("prompt").textContent = prompts[0];
  el("calibrate").textContent = "Cancel";
};
renderer.domElement.addEventListener("pointerup", (event) => {
  if (!picks) return;
  const b = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(
    new T.Vector2(
      ((event.clientX - b.left) / b.width) * 2 - 1,
      1 - ((event.clientY - b.top) / b.height) * 2
    ),
    camera
  );
  const hit = ray.intersectObject(parts.Coat, true)[0];
  if (!hit) return;
  const point = hit.point;
  if (
    (picks.length === 0 && point.x <= 0) ||
    (picks.length > 0 && point.x >= 0) ||
    point.z <= 0
  )
    return;
  picks.push(point.toArray());
  if (picks.length < 3) {
    el("prompt").textContent = prompts[picks.length];
    return;
  }
  applyLandmarks(picks);
  state.landmarks = picks;
  picks = null;
  controls.enabled = true;
  el("prompt").textContent = "";
  el("calibrate").textContent = "Set pocket landmarks";
  sync();
});
let headJoint = null;
function updateHead() {
  if (!headJoint) return;
  const angle = Number(el("headTurn").value),
    localAxis = new T.Vector3(0, 1, 0);
  const parentRotation = headJoint.parent.getWorldQuaternion(
    new T.Quaternion()
  );
  localAxis.applyQuaternion(parentRotation.invert());
  headJoint.quaternion
    .copy(headJoint.userData.rest)
    .premultiply(
      new T.Quaternion().setFromAxisAngle(
        localAxis,
        T.MathUtils.degToRad(angle)
      )
    );
  for (const name of ["Garrison cap", "Service cap"])
    parts[name].rotation.y = T.MathUtils.degToRad(angle);
  el("turnValue").textContent = angle + "°";
  draw();
}
el("headTurn").oninput = updateHead;
const loading = el("loading");
loadStudio(parts, (name) => {
  if (name === "Mannequin") {
    parts.Mannequin.traverse((node) => {
      if (node.isBone && /head$/i.test(node.name)) headJoint = node;
    });
    if (headJoint) {
      headJoint.userData.rest = headJoint.quaternion.clone();
      el("headTurn").disabled = false;
      updateHead();
    }
  }
  if (name === "Coat") {
    studioCoat = true;
    applyLandmarks(
      state.landmarks ?? [
        [106, 1346, 0],
        [-102, 1346, 0],
        [-102, 1318, 0],
      ]
    );
    el("calibrate").disabled = false;
  }
  sync();
})
  .then(() => {
    loading.hidden = true;
  })
  .catch(() => {
    loading.textContent = "Studio asset unavailable";
  });

