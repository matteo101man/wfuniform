import { registerPlugin, Capacitor } from "@capacitor/core";
import { equippedOcp, fieldCatalog, ocpSelection, ocpLimit, setOcpDevice } from "./ocp-accessories.js";
import { fieldLayers, fieldPieces, fieldScene, presets } from "./field-uniform.js";
import { byPrecedence } from "./ribbon-order.js";
import { mountAwardsLibrary } from "./award-library.js";
import { mountInspector } from "./inspector.js";
import { orientationFor } from "./orientation.js";
import { inchLabel } from "./inches.js";
import { projectCallout } from "./item-callout.js";
import { clusterEligible, maxAwards, ribbonBars, decoratedRibbon } from "./oak-clusters.js";
import { setupProfile, refreshServiceProfile } from "./profile.js";
import { pickDraw, extent } from "./item-picking.js";
import { qualifications, skills, clasps, levels } from "./qualifications.js";
import {
  garment,
  rankLabel,
  mountServiceDevices,
  qualificationAvailability,
  buildServiceDevices,
  permitsShoulderDUI,
  shoulderDUICenter,
} from "./service-devices.js";
import { nameplateMeasurement } from "./hardware.js";
import "./style.css";
import { deviceEntries, datumGuide } from "./piece-guides.js";
import { insigniaPicker, insigniaMeshes, profileCrest } from "./insignia.js";
import { mat4, vec3 } from "gl-matrix";
import { Stage } from "./stage.js";
import { ensemble, poseBody, profiles } from "./uniform.js";
import {
  local,
  mountHardware,
  nameCanvas,
  ribbonPath,
  awards,
  tile,
} from "./hardware.js";
import { depthAt } from "./garment.js";
import { tie, waistBelt } from "./accessories.js";
// Present the same iPhone portrait layout on desktop while handhelds use their available viewport.
function sizePreview() {
  const desktop =
    !window.Capacitor?.isNativePlatform?.() &&
    matchMedia("(min-width: 701px) and (hover: hover)").matches;
  document.body.classList.toggle("phone-preview", desktop);
  document.body.style.setProperty(
    "--preview-scale",
    String(Math.min(1, innerHeight / 844, innerWidth / 390))
  );
}
sizePreview();
window.addEventListener("resize", sizePreview);
const el = (id) => document.getElementById(id),
  canvas = document.createElement("canvas");
el("stage").append(canvas);
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem("wfu-profile")) || {};
} catch {}
const state = {
  demoProfile: saved.demoProfile ?? !saved.surname,
  setupDone: saved.setupDone === true,
  history: saved.history,
  profileUnit: saved.profileUnit,
  unitSlots: ["SSI","DUI"].filter(slot => (saved.unitSlots ?? (saved.profileUnit ? ["SSI","DUI"] : [])).includes(slot)),
  family: ["pt","ocp"].includes(saved.family) ? saved.family : "agsu",
  ocpExtras:Array.isArray(saved.ocpExtras)?saved.ocpExtras:[],
  ocpExcluded:saved.ocpExcluded||"",
  ptBelt: saved.ptBelt !== false,
  patchHeights: saved.patchHeights || {},
  outfits: {pt:fieldLayers("pt",saved.outfits?.pt),ocp:fieldLayers("ocp",saved.outfits?.ocp)},
  variant: profiles[saved.variant] ? saved.variant : "MA",
  cap: ["Garrison cap", "Service cap", "Uncovered"].includes(saved.cap)
    ? saved.cap
    : "Garrison cap",
  surname: String(saved.surname ?? "GARZA").slice(0, 20),
  awards: Array.isArray(saved.awards)
    ? [...new Set(saved.awards.filter((i) => Number.isInteger(i) && awards[i]))]
    : [0, 1, 2],
  hidden: Array.isArray(saved.hidden) ? saved.hidden : [],
  insignia: Array.isArray(saved.insignia) ? saved.insignia : [],
  affiliationMode: saved.affiliationMode,
  serviceDevices: saved.serviceDevices,
  qualifications: qualifications(saved.qualifications),
  plateLift: [25.4, 31.75, 38.1, 44.45, 50.8].includes(saved.plateLift)
    ? saved.plateLift
    : 38.1,
  guideVersion: 2,
  guideOverrides:
    saved.guideVersion === 2
      ? saved.guideOverrides || {}
      : Object.fromEntries((saved.guides || []).map((id) => [id, true])),
  awardCounts: saved.awardCounts && typeof saved.awardCounts === "object" ? saved.awardCounts : {},
  measure: false,
  datums: Object.fromEntries(
    Object.entries(saved.datums ?? { MA: saved.landmarks }).filter(
      ([key, points]) =>
        profiles[key] &&
        Array.isArray(points) &&
        [3, 5].includes(points.length) &&
        points.every(
          (p) => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite)
        )
    )
  ),
};
refreshServiceProfile(state);
const save = () => localStorage.setItem("wfu-profile", JSON.stringify(state));
let syncAffiliation = () => {};
let selectedInsignia = [],
  stage,
  parts,
  serial = 0,
  draws = {},
  extra = [],
  insigniaDraws = [],
  insigniaKey = "",
  serviceKey = "",
  serviceTicket = 0,
  serviceDraws = [],
  loadedVariant = "",
  serviceReady = Promise.resolve(),
  plateFrame,
  inspected = "rack",
  pose = 0,
  pan = false,
  picks = null,
  bodyVersion = 0,
  plateVersion = 0;
const ribbonMaps = [], ribbonImages = [], decoratedMaps = new Map();
const rackBars = () => ribbonBars(state.awards, state.awardCounts);
const pendingRibbon = new Map();
function loadRibbon(id) {
  if (!pendingRibbon.has(id)) {
    pendingRibbon.set(id, (async () => {
      const name = awards[id];
      const response = await fetch(ribbonPath(name));
      if (!response.ok) throw Error("Missing ribbon " + name);
      ribbonImages[id] = await createImageBitmap(await response.blob());
      ribbonMaps[id] = stage.texture(name, ribbonImages[id]);
    })().catch(error => { pendingRibbon.delete(id); throw error; }));
  }
  return pendingRibbon.get(id);
}
function ribbonMap(bar) {
  if (!bar.metals.length) return ribbonMaps[bar.id];
  const key = [bar.id, ...bar.metals].join("/");
  if (!decoratedMaps.has(key)) decoratedMaps.set(key, stage.texture("clusters/" + key, decoratedRibbon(ribbonImages[bar.id], bar.metals)));
  return decoratedMaps.get(key);
}
let hardwareGuides = [],
  unitGuides = [],
  serviceGuides = [],
  activeGuides = [],
  guideOptionsKey = "";
const guideCache = new Map();
const inspectedGuide = () =>
  inspected === "rack" ? "inspection" : "plate-" + inspected;
let selectedItem = null;
const guideOn = (id) =>
  state.guideOverrides[id] ??
  (id === "inspection" ||
    id.startsWith("plate-margin") ||
    [
      "plate-top",
      "plate-button",
      "ssi-seam",
      "rdi-edge",
      "cap-crease",
    ].includes(id) ||
    /\/(notch|placement|hem|seam)$/.test(id));
function distinctGuides(entries) {
  const seen = new Set();
  return entries.filter((e) => {
    const key = e.id
      .replace(/\/(left|right)(?=\/|$)/, "/side")
      .replace(/plate-margin-[01]/, "plate-margin")
      .replace(/^plate-(top|button)$/, "plate-center");
    const group = e.id.endsWith("/notch") ? "collar-to-notch" : key;
    const sig = group + " " + e.label;
    if (seen.has(sig)) return false;
    seen.add(sig);
    return true;
  });
}
function guideDraws(shown) {
  const available = [...hardwareGuides, ...unitGuides, ...serviceGuides].filter((e) =>
      e.part === "Coat" ? shown.Coat : e.part === state.cap
    );
  const entries = distinctGuides(available);
  const optionsKey = JSON.stringify(
    entries.map((e) => [e.id, e.title, guideOn(e.id)])
  );
  if (optionsKey !== guideOptionsKey) {
    guideOptionsKey = optionsKey;
    el("guideOptions").replaceChildren(
      ...entries.map((e) => {
        const label = document.createElement("label"),
          input = document.createElement("input");
        label.className = "check";
        input.type = "checkbox";
        input.checked = guideOn(e.id);
        input.onchange = () => {
          state.guideOverrides[e.id] = input.checked;
          updateHardware();
          compose();
        };
        label.append(input, " " + e.title);
        return label;
      })
    );
  }
  activeGuides = [];
  const requested = selectedItem?.guideIds ?? (inspected !== "rack" ? [inspectedGuide()] : null);
  const visible = requested ? available.filter(e => requested.includes(e.id)) : entries.filter(e => state.measure && guideOn(e.id));
  for (const e of visible) {
    if (!e.guide) continue;
    let d = guideCache.get(e.id);
    if (d?.entry !== e) {
      if (d) {
        stage.engine.releaseGeometry(d.geo);
        d.tag.remove();
      }
      const tag = document.createElement("span");
      tag.className = "piece-label";
      tag.dataset.guide = e.id;
      tag.textContent = e.label;
      tag.title = e.title;
      el("stage").append(tag);
      d = {
        geo: stage.geometry(e.guide),
        entry: e,
        revealStart: matchMedia("(prefers-reduced-motion: reduce)").matches ? -Infinity : performance.now(),
        tag,
        mode: "lines",
        castShadow: false,
        mat: { color: [0.9, 0.56, 0.06], unlit: true },
      };
      guideCache.set(e.id, d);
    }
    d.model = e.part === "Coat" ? undefined : draws[e.part].model;
    activeGuides.push(d);
  }
  for (const [id, d] of guideCache)
    if (!activeGuides.includes(d)) {
      stage.engine.releaseGeometry(d.geo);
      d.tag.remove();
      guideCache.delete(id);
    }
  return activeGuides;
}
function projectGuides() {
  if (state.family !== "agsu") { for(const {tag} of activeGuides) tag.hidden=true; return; }
  const info = el("itemInfo");
  const placed = info.hidden ? [] : [{x: info.offsetLeft, y: info.offsetTop, w: info.offsetWidth, h: info.offsetHeight}];
  for (const { tag, entry, model } of activeGuides) {
    const anchor = model
      ? vec3.transformMat4([], entry.anchor, model)
      : entry.anchor;
    const normal = entry.normal || [0, 0, 1];
    const outward = model
      ? vec3.transformMat4([], normal, [...model.slice(0, 12), 0, 0, 0, 1])
      : normal;
    const p = stage.project(anchor);
    tag.hidden =
      Math.abs(p[0]) >= 1 ||
      Math.abs(p[1]) >= 1 ||
      Math.abs(p[2]) >= 1 ||
      vec3.dot(outward, vec3.sub([], stage.eye, anchor)) <= 0;
    if (!tag.hidden) {
      const isMargin = entry.id.startsWith("plate-margin-");
      const anchorX = ((p[0] + 1) * canvas.clientWidth) / 2;
      const x = Math.max(
        1,
        Math.min(
          canvas.clientWidth - tag.offsetWidth - 2,
          anchorX + (entry.id === "plate-margin-0" ? -tag.offsetWidth : isMargin ? 0 : 3)
        )
      );
      const y = ((1 - p[1]) * canvas.clientHeight) / 2 + (isMargin ? 5 : entry.id === "inspection" ? -tag.offsetHeight - 5 : -12),
        w = tag.offsetWidth,
        h = tag.offsetHeight;
      let top;
      for (const shift of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
        const v = y + shift * (h + 3);
        if (
          v >= 0 &&
          v + h < canvas.clientHeight &&
          placed.every(
            (r) =>
              x + w + 2 < r.x ||
              x > r.x + r.w + 2 ||
              v + h + 2 < r.y ||
              v > r.y + r.h + 2
          )
        ) {
          top = v;
          break;
        }
      }
      if (top === undefined) { tag.hidden = true; continue; }
      placed.push({ x, y: top, w, h });
      tag.style.left = x + "px";
      tag.style.top = top + "px";
      tag.style.setProperty("--stem", Math.abs(y - top) + "px");
      tag.style.setProperty("--stem-top", top <= y ? "100%" : y - top + "px");
    }
  }
}
const error = (e) => {
  el("loading").hidden = false;
  el("loading").textContent = e.message;
  console.error(e);
};
function cover() {
  return Object.fromEntries(
    ["Coat", "Trousers", "Shoes", "Mannequin"].map((k) => [
      k,
      !state.hidden.includes(k),
    ])
  );
}
function activeMarks() {
  return state.datums[state.variant] ?? profiles[state.variant].marks;
}
function materials(mesh) {
  return {
    color: {
      coat: [0.64, 0.63, 0.55],
      "issue-fcoat": [0.65, 0.62, 0.56],
      "issue-mshirt": [0.94, 0.96, 0.96],
      "issue-fshirt": [0.84, 0.93, 1],
      trousers: [1.18, 1.24, 1.22],
      "issue-slacks": [0.6, 0.59, 0.56],
    }[mesh.file] ?? [1, 1, 1],
    rough: 0.88,
    map: stage.texture(mesh.file, mesh.bitmap, mesh.textureVersion ?? 0),
  };
}
function qualVisibility() {
  refreshEquipped();
  const { coat, marksmanship, serviceStripes, officerBraid } =
    qualificationAvailability(state.variant,state.serviceDevices?.grade);
  el("serviceCount").disabled = !serviceStripes;
  el("serviceCount").value = serviceStripes ? state.qualifications.service : 0;
  el("overseasCount").disabled = !coat;
  el("braidRow").hidden = !officerBraid;
  el("officerBraid").disabled = !officerBraid;
  el("officerBraid").checked = officerBraid && state.qualifications.braid;
  for (const id of ["qualLevel","qualClasp","secondClasp","thirdClasp"]) el(id).disabled = !marksmanship;
  el("qualLevel").value = marksmanship ? state.qualifications.level : "";
  el("barsRow").hidden = !coat;
  el("stripesRow").hidden = !serviceStripes;
  el("levelRow").hidden = !marksmanship;
  el("thirdClaspRow").hidden = !state.qualifications.second;
  for (const [id, field] of [
    ["secondClasp", "second"],
    ["thirdClasp", "third"],
  ]) {
    const select = el(id);
    select.value = state.qualifications[field];
    for (const option of select.options)
      option.disabled =
        option.value === state.qualifications.clasp ||
        (field === "third" &&
          option.value !== "" &&
          option.value === state.qualifications.second);
  }
  el("claspRow").hidden = !marksmanship || !state.qualifications.level;
}
function updateService() {
  qualVisibility();
  if (!parts || loadedVariant !== state.variant) return;
  const key = JSON.stringify([
    state.variant,
    state.cap,
    state.serviceDevices,
    state.qualifications,
    rackBars().length,
    selectedInsignia.map((s) => [s.slot, s.record.id]),
    activeMarks(),
  ]);
  if (key === serviceKey) return;
  serviceKey = key;
  el("serviceError").textContent = "";
  const ticket = ++serviceTicket;
  for (const d of serviceDraws) stage.engine.releaseGeometry(d.geo);
  serviceDraws = [];
  serviceGuides = [];
  serviceReady = buildServiceDevices(
    parts,
    state.variant,
    state.cap,
    state.serviceDevices,
    {
      serviceCapCleared: true,
      ribbonCount: rackBars().length,
      qualifications: state.qualifications,
      selectedInsignia: selectedInsignia.filter(
        (s) => s.record.kind === s.slot
      ),
      marks: activeMarks(),
    }
  )
    .then((items) => {
      if (ticket !== serviceTicket || loadedVariant !== state.variant) return;
      const keep = new Set(items.map((item) => "service/" + item.key));
      for (const [name, item] of stage.engine.textures)
        if (name.startsWith("service/") && !keep.has(name)) {
          stage.engine.gl.deleteTexture(item.tex);
          stage.engine.textures.delete(name);
        }
      const namedItems = items.map((item) => {
        let title = item.title || item.key.replaceAll("-", " ");
        if (item.key.startsWith("service-cap-"))
          title = item.key.endsWith("officer")
            ? "Officer eagle"
            : item.key.endsWith("sma")
            ? "SMA wreath"
            : "Enlisted disk";
        if (/^(metal-|cast-|sleeve-|[mf]mark-)/.test(item.key))
          title = rankLabel(item.key.split("-").pop());
        if (item.key.startsWith("u-s-letters")) title = "U.S. insignia";
        const branch = state.serviceDevices.branch;
        const branchKey = branch.toLowerCase().replaceAll(" ", "-");
        for (const type of ["officer", "enlisted"]) {
          if (item.key === branchKey + "-" + type)
            return { ...item, title: "Branch Insignia", designation: branch + " " + type };
        }
        if (item.key === "sma-device") title = "Sergeant Major of the Army insignia";
        return { ...item, title };
      });
      serviceGuides = deviceEntries(namedItems);
      if (serviceGuides.some((e) => e.part === "Garrison cap")) {
        const path = parts["Garrison cap"].curtainDatum.guidePath,
          lines = [];
        const upper = path.map((p) => [p[0] + 2, p[1] + 12, p[2] + 1]);
        for (let j = 1; j < upper.length; j++)
          lines.push(...upper[j - 1], ...upper[j]);
        for (const i of [0, upper.length - 1]) {
          lines.push(...path[i], ...upper[i]);
          const next = i === 0 ? 1 : i - 1,
            along = vec3.normalize([], vec3.sub([], upper[next], upper[i]));
          for (const sign of [-1, 1]) {
            const tail = vec3.scaleAndAdd([], upper[i], along, 2.5);
            tail[1] += 1.1 * sign;
            lines.push(...upper[i], ...tail);
          }
        }
        serviceGuides.push({
          id: "cap-crease",
          part: "Garrison cap",
          title: "Cap device to front crease",
          label: "1 in",
          normal: [0.7, 0, 0.7],
          anchor: upper[8],
          guide: { position: Float32Array.from(lines) },
        });
      }
      const fit = garment[state.variant];
      for (const entry of [...serviceGuides]) {
        if (entry.part !== "Coat") continue;
        const left = entry.low[0] > 0;
        const sleeve = items.find(
          (it) =>
            it.key === entry.key && it.hem && it.mesh.position[0] > 0 === left
        );
        if (sleeve) {
          const reference = entry.low.slice();
          reference[1] = sleeve.hem;
          const guide = datumGuide(
            entry.id + "/hem",
            entry.title + " to finished hem",
            reference,
            entry.low,
            1,
            [left ? 8 : -8, 0, 12]
          );
          if (guide) serviceGuides.push({ ...guide, normal: entry.normal });
        } else if (
          entry.key.startsWith("sleeve-") &&
          state.variant.endsWith("A")
        ) {
          const top = entry.high,
            ref = [top[0], fit.ssiSeam, top[2]];
          const guide = datumGuide(
            entry.id + "/seam",
            entry.title + " upper edge to shoulder seam",
            ref,
            top,
            1,
            [left ? 8 : -8, 0, 12]
          );
          if (guide) serviceGuides.push({ ...guide, normal: entry.normal });
        } else if (entry.key.startsWith("badge_")) {
          const [x, y] = activeMarks()[0],
            marksmanship = entry.key.startsWith("badge_marksmanship");
          const rows = Math.ceil(rackBars().length / 3);
          const rackY =
            state.variant === "FB"
              ? y - 50.8
              : y +
                (rows
                  ? (state.variant.endsWith("A") ? 3.175 : 6.35) + 9.525 * rows
                  : 0);
          const datumY = marksmanship ? y : rackY;
          const guide = datumGuide(
            entry.id + "/placement",
            entry.title +
              (marksmanship
                ? " to pocket top"
                : rows
                ? " to ribbon rack"
                : " to garment datum"),
            [x, datumY, depthAt(parts.Coat, x, datumY) ?? entry.low[2]],
            marksmanship ? entry.high : entry.low,
            1,
            [18, 0, 5]
          );
          if (guide) serviceGuides.push(guide);
        } else if (entry.key.startsWith("metal-")) {
          const edge = left ? entry.high : entry.low;
          const seam = [(left ? 1 : -1) * fit.seam, edge[1], fit.z];
          const guide = datumGuide(
            entry.id + "/seam",
            entry.title + " to shoulder seam",
            seam,
            edge,
            0,
            [0, 9, 10]
          );
          if (guide) serviceGuides.push({ ...guide, normal: [0, 1, 0] });
        } else if (
          fit.notch &&
          entry.axes[2] === 3 &&
          !entry.key.startsWith("badge_") &&
          !entry.key.startsWith("clasp_")
        ) {
          const [x, y] = fit.notch,
            xx = left ? x : -x;
          const center = entry.high.map((v, i) => (v + entry.low[i]) / 2);
          const notch = [xx, y, depthAt(parts.Coat, xx, y) ?? center[2]];
          const guide = datumGuide(
            entry.id + "/notch",
            entry.title + " center to lapel notch",
            notch,
            center,
            1,
            [left ? 17 : -17, 0, 6]
          );
          if (guide) serviceGuides.push(guide);
        }
      }
      const groupKey = (i) =>
        [
          i.part,
          i.key,
          i.part === "Coat" && !i.single && i.mesh.position[0] > 0,
        ].join("/");
      const groups = new Map();
      for (const i of namedItems) {
        const k = groupKey(i);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(i.mesh);
      }
      function itemGuideIds(item) {
        const side = item.part === "Coat" && !item.single ? (item.mesh.position[0] > 0 ? "left" : "right") : "";
        const id = [item.part, item.key, side].join("/");
        if (item.part === "Garrison cap") return ["cap-crease"];
        const placement = serviceGuides.filter(g => g.id.startsWith(id + "/"));
        return placement.length ? placement.map(g => g.id) : [];
      }
      serviceDraws = namedItems.map((item) => ({
        info: {
          title: item.title,
          designation: item.designation,
          selectionId: groupKey(item),
          orientation: orientationFor(item, state.variant),
          dimensions: extent(groups.get(groupKey(item)), item.axes),
          guideIds: itemGuideIds(item),
        },
        part: item.part,
        geo: stage.geometry(item.mesh),
        doubleSided: true,
        mat: item.finishMap
          ? {
              ...item.material,
              map: stage.texture("service/" + item.key, item.finishMap),
            }
          : item.material ?? {
              color: [1, 1, 1],
              rough: item.rough ?? 0.65,
              map: stage.texture("service/" + item.key, item.image),
            },
      }));
      compose();
    })
    .catch((e) => {
      if (ticket === serviceTicket) {
        serviceKey = "";
        el("serviceError").textContent = "Could not load insignia artwork.";
        console.error(e);
      }
    });
}
function updateHardware() {
  if (!parts || loadedVariant !== state.variant) return;
  updateService();
  extra.forEach((d) => stage.engine.releaseGeometry(d.geo));
  extra = [];
  const bars = rackBars();
  const data = mountHardware(
    parts.Coat,
    activeMarks(),
    state.variant,
    bars.map(bar => bar.id),
    state.plateLift
  );
  plateFrame = data.plate;
  hardwareGuides = [];
  if (data.guide)
    hardwareGuides.unshift({
      id: "inspection",
      title: "Ribbon rack placement",
      part: "Coat",
      guide: data.guide,
      anchor: data.anchor,
      label: data.label,
    });
  if (plateFrame)
    for (const dim of ["width", "height"]) {
      hardwareGuides.push({
        id: "plate-" + dim,
        title: "Nameplate " + dim,
        part: "Coat",
        ...nameplateMeasurement(plateFrame, dim),
      });
    }
  if (plateFrame) {
    const marks = activeMarks();
    const onCoat = (x, y) => [
      x,
      y,
      depthAt(parts.Coat, x, y) ?? plateFrame.center[2],
    ];
    const center = local(plateFrame, 0, 0, 1.8);
    if (data.bounds)
      for (const [i, side] of [
        [0, -1],
        [1, 1],
      ]) {
        const edge = local(plateFrame, side * 38.1, 0, 1.8);
        const guide = datumGuide(
          "plate-margin-" + i,
          "Nameplate pocket margin, " +
            (side === 1 ? "wearer’s left" : "wearer’s right"),
          onCoat(data.bounds[i], edge[1]),
          edge,
          0,
          [0, -19, 4]
        );
        if (guide) hardwareGuides.push(guide);
      }
    for (const [id, title, mark, offset] of [
      ["button", "Nameplate center to button", marks[2], -46],
      ["top", "Nameplate center to pocket top", marks[1], 46],
    ]) {
      if (id === "top" && state.variant === "FB") continue;
      const guide = datumGuide(
        "plate-" + id,
        title,
        onCoat(mark[0], mark[1]),
        center,
        1,
        [offset, 0, 6]
      );
      if (guide) hardwareGuides.push(guide);
    }
  }
  el("plateInfo").hidden = inspected === "rack";
  el("inspectPlate").setAttribute(
    "aria-expanded",
    String(inspected !== "rack")
  );
  el("plateWidth").setAttribute("aria-pressed", String(inspected === "width"));
  el("plateHeight").setAttribute(
    "aria-pressed",
    String(inspected === "height")
  );
  if (data.bounds && plateFrame) {
    const x = (data.bounds[0] + data.bounds[1]) / 2,
      half = 38.1 * plateFrame.right[0];
    el("margins").textContent =
      "Front-plane margins, " +
      inchLabel(x - half - data.bounds[0]) + " / " +
      inchLabel(data.bounds[1] - x - half);
  } else
    el("margins").textContent =
      state.variant === "FB"
        ? "Centered on the wearer’s right chest"
        : "Set both pocket edges to check centering";
  data.items.forEach((item, index) => {
    const bar = item.id != null ? bars[index] : null;
    extra.push({
      info: {
        title:
          item.id != null
            ? awards[item.id] + " ribbon"
            : state.surname + " nameplate",
        dimensions:
          bar ? "1⅜ × ⅜ in" : "3 × 1 in",
        guideIds: bar ? ["inspection"] : data.bounds ? ["plate-margin-0","plate-margin-1"] : ["plate-button"],

        devices: bar?.metals.length ? [...new Set(bar.metals)].map(m => bar.metals.filter(v => v === m).length + " " + m).join(", ") + " OLC" : "",
      },
      geo: stage.geometry(item.mesh),
      doubleSided: true,
      mat: {
        color: [1, 1, 1],
        rough: 0.86,
        map:
          item.id != null
            ? ribbonMap(bar)
            : stage.texture(
                "nameplate",
                nameCanvas(state.surname),
                ++plateVersion
              ),
      },
    });
  });
  const key = JSON.stringify([
    state.variant,
    state.variant === "FB" ? Math.ceil(rackBars().length / 3) : 0,
    activeMarks(),
    state.serviceDevices,
    selectedInsignia.map((s) => [s.slot, s.record.id]),
  ]);
  if (key === insigniaKey) return;
  insigniaKey = key;
  insigniaDraws.forEach((d) => stage.engine.releaseGeometry(d.geo));
  insigniaDraws = [];
  const unitItems = [];
  const keep = new Set(
    selectedInsignia.flatMap((s) => [
      "unit/" + s.record.id,
      "unit/" + s.record.id + "-opposite",
    ])
  );
  for (const [name, item] of stage.engine.textures)
    if (name.startsWith("unit/") && !keep.has(name)) {
      stage.engine.gl.deleteTexture(item.tex);
      stage.engine.textures.delete(name);
    }
  for (const { record, art, slot } of selectedInsignia) {
    if (slot === "deployment") continue;
    if (slot === "DUI" && !permitsShoulderDUI(state.serviceDevices)) continue;
    for (const mesh of insigniaMeshes(
      slot === record.kind ? record : { ...record, kind: slot },
      art,
      parts.Coat,
      state.variant,
      activeMarks(),
      Math.ceil(rackBars().length / 3),
      shoulderDUICenter(state.variant, state.serviceDevices)
    )) {
      unitItems.push({
        part: "Coat",
        mesh,
        key: slot,
        axes: mesh.axes,
        single: slot !== "DUI",
      });
      insigniaDraws.push({
        info: {
          title: record.name + " (" + slot + ")",
          dimensions: extent(mesh, mesh.axes),
          guideIds: [],
        },
        geo: stage.geometry(mesh),
        doubleSided: true,
        mat: {
          color: [1, 1, 1],
          rough: record.kind === "SSI" ? 0.88 : 0.42,
          map: stage.texture(
            "unit/" +
              record.id +
              (mesh.frameIndex === 1 && art.opposite ? "-opposite" : ""),
            mesh.sprite.image
          ),
        },
      });
    }
  }
  unitGuides = deviceEntries(unitItems);
  for (const entry of [...unitGuides]) {
    let guide;
    if (entry.key === "SSI") {
      const top = entry.high,
        seam = [top[0], garment[state.variant].ssiSeam, top[2]];
      guide = datumGuide(
        "ssi-seam",
        "Sleeve patch to shoulder seam",
        seam,
        top,
        1,
        [6, 0, 15]
      );
    } else if (entry.key === "DUI") {
      const sign = entry.high[0] > 0 ? 1 : -1,
        fit = garment[state.variant];
      const center = entry.low.map((v, i) => (v + entry.high[i]) / 2);
      const button = [sign * fit.button, center[1], fit.z];
      guide = datumGuide(
        entry.id + "/placement",
        entry.title + " center to loop button",
        button,
        center,
        0,
        [0, 8, 12]
      );
    } else if (entry.key === "RDI" && state.variant !== "FB") {
      const [x, y] = activeMarks()[1];
      guide = datumGuide(
        "rdi-edge",
        "Regimental insignia to pocket top",
        [x, y, depthAt(parts.Coat, x, y) ?? entry.low[2]],
        entry.low,
        1,
        [-19, 0, 4]
      );
    }
    if (guide) {
      unitGuides.push({ ...guide, normal: entry.normal });
      unitItems.forEach((item, index) => {
        if (item.key !== entry.key) return;
        if (!item.single && (item.mesh.position[0] > 0) !== entry.id.endsWith("/left")) return;
        insigniaDraws[index].info.guideIds.push(guide.id);
      });
    }
  }
}
function compose(bodyChanged = false) {
  if (state.family !== "agsu") return;
  if (!parts || loadedVariant !== state.variant) return;
  const shown = cover();
  if (bodyChanged) {
    const m = poseBody(
      parts.Mannequin,
      state.variant,
      { ...shown, cap: state.cap === "Uncovered" ? null : state.cap },
      pose
    );
    stage.geometry(m, draws.Mannequin.geo, ++bodyVersion);
  }
  const visible = Object.entries(draws)
    .filter(([k]) =>
      k.endsWith("cap")
        ? k === state.cap
        : ["Underblouse", "Tie"].includes(k)
        ? shown.Coat
        : k.startsWith("Belt")
        ? shown.Trousers
        : shown[k]
    )
    .map(([, d]) => d);
  for (const cap of ["Garrison cap", "Service cap"]) {
    const rotation = mat4.fromYRotation([], (pose * Math.PI) / 180);
    if (shown.Coat) {
      const female = state.variant[0] === "F";
      mat4.translate(rotation, rotation, [
        0,
        female ? -7 : -10,
        female ? -2 : state.variant === "MB" ? 6 : -9,
      ]);
    }
    draws[cap].model = rotation;
  }
  if (shown.Shoes)
    visible.push({
      ...draws.Shoes,
      flip: true,
      model: mat4.fromScaling([], [-1, 1, 1]),
    });
  if (selectedItem && ![...extra, ...serviceDraws, ...insigniaDraws].some(d => d.geo === selectedItem.geo)) selectedItem = null;
  stage.draws = [
    ...visible,
    ...guideDraws(shown),
    ...serviceDraws
      .filter((d) => (d.part === "Coat" ? shown.Coat : d.part === state.cap))
      .map((d) =>
        d.part === "Coat" ? d : { ...d, model: draws[d.part].model }
      ),
    ...(shown.Coat ? [...extra, ...insigniaDraws] : []),
  ];
  for (const draw of stage.draws) {
    draw.selected = !!selectedItem && (draw.info?.selectionId ?? draw.geo) === (selectedItem.selectionId ?? selectedItem.geo);
  }
  stage.request(true);
  save();
}
async function changeVariant() {
  const ticket = ++serial;
  el("loading").hidden = false;
  el("loading").textContent = "Loading models";
  picks = null;
  el("prompt").textContent = "";
  el("calibrate").textContent = "Set garment landmarks";
  el("calibrate").disabled = true;
  const allowShoulder = state.variant.endsWith("A");
  const heraldType = el("heraldType");
  for (const opt of heraldType.options)
    opt.disabled = !allowShoulder && opt.value === "SSI";
  if (heraldType.selectedOptions[0]?.disabled) {
    heraldType.value = "RDI";
    heraldType.dispatchEvent(new Event("change"));
  }
  el("plateRange").hidden = state.variant !== "FB";
  const loaded = await ensemble(state.variant);
  if (ticket !== serial) return;
  for (const d of Object.values(draws)) stage.engine.releaseGeometry(d.geo);
  parts = loaded;
  loadedVariant = state.variant;
  serviceKey = "";
  insigniaKey = "";
  draws = Object.fromEntries(
    Object.entries(parts).map(([name, m]) => [
      name,
      { geo: stage.geometry(m), mat: materials(m), doubleSided: true },
    ])
  );
  if (parts.Underblouse)
    draws.Tie = {
      geo: stage.geometry(tie(parts.Underblouse)),
      doubleSided: true,
      mat: { color: [0.072, 0.059, 0.039], rough: 0.92 },
    };
  if (state.variant === "MB")
    draws.Belt = {
      geo: stage.geometry(waistBelt(parts.Trousers)),
      doubleSided: true,
      mat: { color: [0.105, 0.055, 0.025], rough: 0.81 },
    };
  if (draws.Belt) {
    const z = depthAt(parts.Trousers, 0, 997) ?? 100;
    const mount = {
      center: [0, 997, z + 5],
      right: [1, 0, 0],
      up: [0, 1, 0],
      normal: [0, 0, 1],
    };
    for (const [i, [x, y, w, h]] of [
      [0, 14, 39, 3],
      [0, -14, 39, 3],
      [-18, 0, 3, 28],
      [18, 0, 3, 28],
      [4, 0, 27, 2],
    ].entries()) {
      draws["Belt" + i] = {
        geo: stage.geometry(tile(mount, x, y, w, h, 2)),
        doubleSided: true,
        mat: { color: [0.43, 0.29, 0.12], rough: 0.4, metal: 0.55 },
      };
    }
  }
  updateHardware();
  compose(true);
  await serviceReady;
  if (ticket !== serial) return;
  el("headTurn").disabled = false;
  el("calibrate").disabled = false;
  el("loading").hidden = true;
}
function focus(full, animate = true) {
  const y = state.variant[0] === "F" ? -38 : 0;
  const target = full ? [0, 875 + y, 0] : [0, 1340 + y, 105];
  const eye = vec3.add(
    [],
    target,
    full
      ? [500, 185, 3990]
      : [
          0,
          0,
          Math.max(1110, (600 * canvas.clientHeight) / canvas.clientWidth),
        ]
  );
  stage.frameCamera(target, eye, animate);
  el("frame").textContent = full ? "Chest view" : "Full view";
  stage.request();
}
function check(parent, title, on, change, img) {
  const label = document.createElement("label");
  label.className = "check";
  const c = document.createElement("input");
  c.type = "checkbox";
  c.checked = on;
  c.onchange = () => change(c.checked);
  label.append(c);
  if (img) {
    const im = new Image();
    im.src = img;
    im.className = "swatch";
    im.alt = "";
    label.append(im);
  }
  label.append(title);
  el(parent).append(label);
}
async function setRibbon(id,enabled) {
  if (enabled) await loadRibbon(id);
  state.awards = state.awards.filter(value => value !== id);
  if (enabled) state.awards.push(id);
  refreshEquipped();
  updateHardware();
  compose();
  save();
}
  function equippedRow(group,title,img,remove) {
    const line=document.createElement("div"), icon=new Image(), name=document.createElement("span"),button=document.createElement("button");
    line.className="equipped-award";icon.src=img;icon.alt="";name.textContent=title;
    button.type="button";button.className="award-step";button.textContent="−";
    button.setAttribute("aria-label","Remove "+title);button.title="Remove "+title;button.onclick=remove;
    line.append(icon,name,button);group.append(line);
  }

let equippedKey;
function refreshEquipped() {
  const group=el("awards");
  const q=state.qualifications;
  const marksmanship=qualificationAvailability(state.variant,state.serviceDevices?.grade).marksmanship;
  const level=marksmanship && q.level;
  const key=JSON.stringify([state.awards,state.awardCounts,q.skill,level]);
  if(key===equippedKey)return;
  equippedKey=key;
  group.replaceChildren();
  const row=(...args)=>equippedRow(group,...args);
  for(const id of [...state.awards].sort(byPrecedence)){
    row(awards[id],ribbonPath(awards[id]),()=>setRibbon(id,false));
    if(!clusterEligible(id))continue;
    const label=document.createElement("label"),select=document.createElement("select");
    label.className="award-count";select.setAttribute("aria-label",awards[id]+" award count");
    for(let n=1;n<=maxAwards;n++)select.add(new Option(String(n),String(n)));
    select.value=String(state.awardCounts[id] ?? 1);
    select.onchange=()=>{state.awardCounts[id]=Number(select.value);updateHardware();compose();save();};
    label.append("Times awarded",select);group.append(label);
  }
  function removeBadge(field){const input=el(field);input.value="";input.dispatchEvent(new Event("change",{bubbles:true}));}
  if(q.skill)row(skills[q.skill][0]+" Badge","./qualifications/badge_"+q.skill+"badge.webp",()=>removeBadge("skillBadge"));
  if(level)row(level+" Marksmanship Qualification Badge","./qualifications/badge_marksmanship-"+level.toLowerCase()+"-badge.webp",()=>removeBadge("qualLevel"));
}
function wire() {
  for (const [id, field, choices] of [
    ["serviceCount", "service"],
    ["overseasCount", "overseas"],
    ["qualLevel", "level", levels.map((v) => [v, v])],
    ["qualClasp", "clasp", Object.entries(clasps)],
    ["secondClasp", "second", Object.entries(clasps)],
    ["thirdClasp", "third", Object.entries(clasps)],
    [
      "skillBadge",
      "skill",
      Object.entries(skills).map(([v, [title]]) => [v, title]),
    ],
  ]) {
    const input = el(id);
    if (choices) {
      if (id !== "qualClasp") input.add(new Option("None", ""));
      for (const [value, title] of choices) input.add(new Option(title, value));
    }
    input.value = state.qualifications[field];
    input.onchange = () => {
      if (input.disabled) return;
      state.qualifications = qualifications({
        ...state.qualifications,
        [field]: input.value,
      });
      input.value = state.qualifications[field];
      updateService();
      compose();
    };
  }
  el("officerBraid").onchange = e => {
    if (e.target.disabled) return;
    state.qualifications.braid = e.target.checked;
    updateService();
    compose();
  };
  state.serviceDevices = mountServiceDevices(
    el("serviceControls"),
    state.serviceDevices,
    (selection) => {
      const branchChanged = selection.branch !== state.serviceDevices.branch;
      state.serviceDevices = selection;
      if (branchChanged) syncAffiliation();
      qualVisibility();
      updateHardware();
      compose();
    }
  );
  for (const name of ["Mannequin", "Coat", "Trousers", "Shoes"])
    check(
      "layers",
      name === "Coat" ? "Coat or shirt" : name,
      !state.hidden.includes(name),
      (on) => {
        state.hidden = state.hidden.filter((v) => v !== name);
        if (!on) state.hidden.push(name);
        compose(true);
      }
    );
  el("variant").replaceChildren(...["A","B"].map(c=>new Option("Class "+c,state.variant[0]+c)));
  el("variant").value = state.variant;
  el("variant").onchange = () => {
    state.variant = el("variant").value;
    inspected = "rack";
    changeVariant().catch(error);
  };
  el("surname").value = state.surname;
  el("surname").oninput = (e) => {
    state.surname = e.target.value;
    updateHardware();
    compose();
  };
  el("cap").value = state.cap;
  el("inspectCap").hidden = state.cap === "Uncovered";
  el("inspectCap").onclick = () => {
    if (!parts || !draws[state.cap]) return;
    const garrison = state.cap === "Garrison cap",
      female = state.variant[0] === "F";
    const f = parts["Garrison cap"].curtainDatum.frame;
    const center = garrison
      ? [f.center[2], f.center[1], -f.center[0]]
      : [0, female ? 1690 : 1747, female ? 60 : 90];
    const model = draws[state.cap].model;
    const target = vec3.transformMat4([], center, model);
    const direction = garrison
      ? [f.normal[2] + 0.3, 0.18, -f.normal[0]]
      : [0.25, 0.18, 1];
    vec3.normalize(direction, direction);
    const eye = vec3.scaleAndAdd(
      [],
      center,
      direction,
      Math.max(175, (175 * canvas.clientHeight) / canvas.clientWidth)
    );
    stage.frameCamera(target, vec3.transformMat4([], eye, model));
    el("frame").textContent = "Full view";
    stage.request();
  };
  el("cap").onchange = (e) => {
    state.cap = e.target.value;
    el("inspectCap").hidden = state.cap === "Uncovered";
    updateService();
    compose(true);
    focus(true);
  };
  el("plateLift").value = String(state.plateLift);
  el("plateLift").onchange = (e) => {
    state.plateLift = Number(e.target.value);
    updateHardware();
    compose();
  };
  el("measure").checked = state.measure;
  el("measure").onchange = (e) => {
    selectedItem = null;
    inspected = "rack";
    state.measure = e.target.checked;
    updateHardware();
    compose();
  };
  el("headTurn").oninput = (e) => {
    pose = +e.target.value;
    el("turnValue").textContent = pose + "°";
    compose(true);
  };
  for (const [id, k] of [
    ["near", 0.75],
    ["far", 1.33],
  ])
    el(id).onclick = () => stage.zoom(k);
  for (const mode of ["orbit", "pan"])
    el(mode).onclick = () => {
      pan = mode === "pan";
      for (const id of ["orbit", "pan"])
        el(id).setAttribute("aria-pressed", String(id === mode));
    };
  function inspect(dimension) {
    if (!parts || !plateFrame) return;
    selectedItem = null;
    inspected = dimension;
    if (!guideOn(inspectedGuide()))
      state.guideOverrides[inspectedGuide()] = true;
    
    updateHardware();
    compose();
    // Sight through the pocket center in garment coordinates so differences
    // in crest, plate and button depth do not shift their apparent center.
    const target = local(plateFrame, 0, 0, 1.8);
    const eye = vec3.add([], target, [
      0, 0, Math.max(260, (220 * canvas.clientHeight) / canvas.clientWidth),
    ]);
    stage.frameCamera(target, eye);
    el("frame").textContent = "Full view";
    stage.request();
  }
  el("inspectPlate").onclick = () => inspect("width");
  el("plateWidth").onclick = () => inspect("width");
  el("plateHeight").onclick = () => inspect("height");
  el("rackView").onclick = () => {
    selectedItem = null;
    inspected = "rack";
    updateHardware();
    compose();
    if (!parts) return;
    const [x, y] = activeMarks()[0];
    const target = [x, y, depthAt(parts.Coat, x, y) ?? 0];
    const eye = vec3.add([], target, [
      40,
      14,
      Math.max(335, (245 * canvas.clientHeight) / canvas.clientWidth),
    ]);
    stage.frameCamera(target, eye);
    el("frame").textContent = "Full view";
    stage.request();
  };
  el("frame").onclick = () => focus(el("frame").textContent === "Full view");
  el("axis").onclick = () => focus(false);
  const pointers = new Map();
  let tap = null;
  canvas.onpointerdown = (e) => {
    stage.cameraMove = null;
    tap = pointers.size ? null : [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
  };
  canvas.onpointermove = (e) => {
    if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 5)
      tap = null;
    const last = pointers.get(e.pointerId);
    if (!last || picks) return;
    const next = [e.clientX, e.clientY];
    pointers.set(e.pointerId, next);
    if (pointers.size === 2) {
      const other = [...pointers.entries()].find(
        ([id]) => id !== e.pointerId
      )[1];
      const dist = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]);
      stage.zoom(Math.max(1, dist(last)) / Math.max(1, dist(next)));
      stage.pan((next[0] - last[0]) / 2, (next[1] - last[1]) / 2);
    } else
      stage[pan || e.buttons === 2 ? "pan" : "orbit"](
        next[0] - last[0],
        next[1] - last[1]
      );
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointercancel = (e) => pointers.delete(e.pointerId);
  canvas.onpointerup = (e) => {
    pointers.delete(e.pointerId);
    if (picks) pick(e);
    else if (tap) {
      const rect = canvas.getBoundingClientRect();
      const hit = pickDraw(
        stage,
        ((e.clientX - rect.left) * 2) / rect.width - 1,
        1 - ((e.clientY - rect.top) * 2) / rect.height
      );
      selectedItem = hit && selectedItem && (hit.selectionId ?? hit.geo) === (selectedItem.selectionId ?? selectedItem.geo) ? null : hit;
      if (inspected !== "rack") {
        inspected = "rack";
        el("plateInfo").hidden = true;
        el("inspectPlate").setAttribute("aria-expanded","false");
      }
      compose();
    }
    tap = null;
  };
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      stage.zoom(Math.exp(Math.sign(e.deltaY) * 0.1));
    },
    { passive: false }
  );
  el("calibrate").onclick = () => {
    picks = picks ? null : [];
    if (picks) focus(false);
    promptPick();
  };
}
function promptPick() {
  const prompts =
    state.variant === "FB"
      ? [
          "Tap the wearer’s left collar tip",
          "Tap the horizontal center of the wearer’s right chest",
          "Tap the center of the top shirt button",
        ]
      : [
          "Tap the middle of the left pocket top",
          "Tap the middle of the right pocket top",
          "Tap the top of the right flap button",
          "Tap the outer corner of the right pocket top",
          "Tap its inner corner",
        ];
  el("prompt").textContent = picks ? prompts[picks.length] : "";
  el("calibrate").textContent = picks ? "Cancel" : "Set garment landmarks";
}
function pick(e) {
  const b = canvas.getBoundingClientRect(),
    sx = ((e.clientX - b.left) / b.width) * 2 - 1,
    sy = 1 - ((e.clientY - b.top) / b.height) * 2;
  const a = stage.unproject(sx, sy, -1),
    v = vec3.sub([], stage.unproject(sx, sy, 1), a);
  if (v[2] >= 0) return;
  let z = 100,
    x,
    y;
  for (let i = 0; i < 10; i++) {
    const t = (z - a[2]) / v[2];
    x = a[0] + v[0] * t;
    y = a[1] + v[1] * t;
    z = depthAt(parts.Coat, x, y);
    if (z === null) return;
  }
  if (
    picks.length === 0
      ? x <= 0
      : picks.length === 2 && state.variant === "FB"
      ? Math.abs(x) > 35
      : x >= 0
  )
    return;
  picks.push([x, y]);
  if (picks.length === (state.variant === "FB" ? 3 : 5)) {
    state.datums[state.variant] = picks;
    picks = null;
    updateHardware();
    compose();
  }
  promptPick();
}
async function boot() {
  stage = new Stage(canvas);
  const field = fieldScene(stage,materials);
  wire();
  const tipButton=el("coffeeTip"),status=el("tipStatus");
  const coffee=registerPlugin("CoffeeTip");
  tipButton.onclick=async()=>{
    status.textContent="";
    if(Capacitor.getPlatform()!=="ios"){
      status.textContent="Optional tips are available through the iOS app.";
      return;
    }
    tipButton.disabled=true;
    try {
      const {status:result}=await coffee.purchase();
      if(result==="purchased")status.textContent="Thank you for the coffee!";
      if(result==="pending")status.textContent="Awaiting App Store approval.";
    } catch(err) {
      status.textContent=err.message || "The tip could not be processed.";
    } finally {tipButton.disabled=false;}
  };
  setupProfile(state, save, state.demoProfile);
  mountInspector();
  refreshEquipped();
  mountAwardsLibrary(state,setRibbon);
  function changeOcp(item,on){
    setOcpDevice(state,item.id,on);
    return showFamily(false);
  }
  mountAwardsLibrary(state,setRibbon,{
    catalog:fieldCatalog,active:item=>ocpSelection(state).includes(item.id),
    limit:item=>ocpLimit(state,item),change:changeOcp
  });
  stage.overlay = () => {
    const info = el("itemInfo"),
      draw =
        selectedItem && stage.draws.find((d) => d.geo === selectedItem.geo);
    if (!draw) {
      selectedItem = null;
      info.hidden = true;
    } else {
      const anchor = draw.model
        ? vec3.transformMat4([], selectedItem.anchor, draw.model)
        : selectedItem.anchor;
      const p = stage.project(anchor);
      const eye = draw.model
        ? vec3.transformMat4([], stage.eye, mat4.invert([], draw.model))
        : stage.eye;
      info.hidden =
        p.some((n) => Math.abs(n) > 1) ||
        vec3.dot(selectedItem.normal, vec3.sub([], eye, selectedItem.anchor)) <=
          0;
      if (!info.hidden) projectCallout(selectedItem, p, canvas.clientWidth, canvas.clientHeight);
    }
    el("itemLeader").style.display = info.hidden ? "none" : "block";
    projectGuides();
    for (let i = 0; i < 3; i++) {
      const m = stage.viewMatrix;
      el("axis").children[i].style.transform =
        "translate(" + m[i * 4] * 18 + "px," + -m[i * 4 + 1] * 18 + "px)";
    }
  };
  await stage.light();
  await Promise.all([...new Set([...Array(9).keys(), ...state.awards])].map(loadRibbon));
  let viewRevision = 0;
  async function showFamily(frame = true) {
    const ticket = ++viewRevision;
    const family = state.family, fieldMode = family !== "agsu";
    el("family").value = family;
    el("fieldPanel").dataset.family=family;
    const heraldType=el("heraldType");
    for(const o of heraldType.options)o.hidden=family==="ocp"?!["SSI","deployment"].includes(o.value):o.value==="deployment";
    if(heraldType.selectedOptions[0]?.hidden){heraldType.value="SSI";heraldType.onchange?.();}
    el("ocpOptions").hidden=family!=="ocp";
    el("fieldPanel").hidden = !fieldMode;
    el("rackView").hidden = fieldMode;
    el("ptPreset").hidden = family !== "pt";
    el("ptPreset").labels[0].hidden = family !== "pt";
    picks = null;
    selectedItem = null;
    el("prompt").textContent = "";
    save();
    try {
      if (fieldMode) {
        ++serial;
        if (frame) { stage.draws = []; stage.request(); }
        const layers = state.outfits[family];
        el("fieldLayers").replaceChildren(...Object.entries(fieldPieces)
          .filter(([id]) => id.startsWith(family+"-"))
          .map(([id,[name]]) => {
            const row=document.createElement("label"), box=document.createElement("input");
            row.className="check"; box.type="checkbox"; box.checked=layers.includes(id);
            box.onchange=()=>{
              state.outfits[family]=box.checked ? [...layers,id] : layers.filter(v=>v!==id);
              showFamily(false);
            };
            row.append(box,name); return row;
          }));
        el("ptPreset").value=["summer","winter"].find(key=>presets[key].length===layers.length && presets[key].every(id=>layers.includes(id))) || "custom";
        el("loading").textContent="Loading uniform"; el("loading").hidden=false;
        el("ptBeltRow").hidden=family!=="pt";
        el("ptBelt").checked=state.ptBelt;
        const accessories=equippedOcp(state);
        if(family==="ocp"){
          const list=el("ocpEquipped");list.replaceChildren();
          for(const id of ocpSelection(state)){
            const item=fieldCatalog.find(i=>i.id===id);
            equippedRow(list,item.name,item.image,()=>changeOcp(item,false));
          }
        }
        const deployment=selectedInsignia.find(v=>v.slot==="deployment");
        const unit=selectedInsignia.find(v=>v.slot==="SSI");
        const needsHeight=family==="ocp" && layers.includes("ocp-coat") && !layers.includes("ocp-fleece") && unit && !unit.record.heightMm && !unit.record.widthMm;
        for(const [prefix,item] of [["patchMeasure",unit],["deploymentMeasure",deployment]]){
          const needed=family==="ocp" && layers.includes("ocp-coat") && !layers.includes("ocp-fleece") && item && !item.record.heightMm && !item.record.widthMm;
          el(prefix+"Row").hidden=!needed;
          if(!needed)continue;
          const input=el(prefix),id=item.record.id;
          input.value=state.patchHeights[id]??"";
          input.onchange=()=>{
            if(!input.reportValidity())return;
            if(input.value)state.patchHeights[id]=input.valueAsNumber;
            else delete state.patchHeights[id];
            showFamily(false);
          };
        }
        await field.show(layers,state.variant.startsWith("F"),{
          surname:state.surname, grade:state.serviceDevices.grade, ssi:unit, measuredPatchHeight:needsHeight ? state.patchHeights[unit.record.id]*25.4 : null,
          belt:state.ptBelt, deployment, deploymentHeight:state.patchHeights[deployment?.record.id]*25.4, ...accessories,
        });
      } else {
        stage.draws=[]; field.clear();
        await changeVariant();
      }
      if(ticket!==viewRevision) return;
      el("loading").hidden=true;
      if(frame) focus(fieldMode,false);
    } catch(err) { if(ticket===viewRevision) error(err); }
  }
  el("family").onchange=e=>{state.family=e.target.value;showFamily();};
  el("ptBelt").onchange=e=>{state.ptBelt=e.target.checked;showFamily(false);};
  el("ptPreset").onchange=e=>{state.outfits.pt=[...presets[e.target.value]];showFamily(false);};
  await showFamily();
  new ResizeObserver(() => stage.request()).observe(canvas);
  let catalogLoad = null;
  el("heraldry").hidden = false;
  const openCatalog = () =>
    (catalogLoad ??= insigniaPicker(
      (picked,mode) => {
        selectedInsignia = picked;
        state.affiliationMode = mode;
        state.insignia = picked.filter(v=>v.slot!=="RDI" || mode!=="profile").map((v) =>
          v.slot === v.record.kind
            ? v.record.id
            : { id: v.record.id, slot: v.slot }
        );
        save();
        if(state.family==="ocp")showFamily(false);
        else {updateHardware();compose();}
      },
      state.insignia,
      {
        mode:state.affiliationMode, getBranch:()=>state.serviceDevices.branch,
        unitId:state.profileUnit?.categoryId, unitSlots:state.unitSlots,
        overrideUnitSlot(slot) { state.unitSlots = state.unitSlots.filter(s => s !== slot); save(); },
      }
    ).catch(() => {
      el("heraldry").hidden = false;
      catalogLoad = null;
      el("heraldStatus").textContent = "Catalog unavailable";
    }));
  el("heraldry").ontoggle = () => {
    if (el("heraldry").open) openCatalog();
  };
  syncAffiliation = () => {
    if (catalogLoad || profileCrest(state.serviceDevices.branch))
      openCatalog().then(picker=>picker?.applyProfile());
  };
  if (state.unitSlots.length || state.insignia.length || profileCrest(state.serviceDevices.branch)) openCatalog();
  if (import.meta.env.DEV)
    window.wfBench = {
      orbit: (k) => stage.orbit(k, 0),
      paint: () => stage.paint(),
      gl: stage.engine.gl,
      stage,
      parts: () => parts,
    };
}
boot().catch(error);
