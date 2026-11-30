import { shoulderSlide } from "./shoulder-slide.js";
import { skills, clasps, sleeveDevices } from "./qualifications.js";
import { capGrade, mountedCasting } from "./cap-grade.js";
import { artwork } from "./insignia.js";
import { depthAt, tangentMount } from "./garment.js";

export const grades = {
  pv1: "Private",
  pv2: "Private",
  pfc: "Private first class",
  spc: "Specialist",
  cpl: "Corporal",
  sgt: "Sergeant",
  ssg: "Staff sergeant",
  sfc: "Sergeant first class",
  msg: "Master sergeant",
  "1sg": "First sergeant",
  sgm: "Sergeant major",
  csm: "Command sergeant major",
  sma: "Sergeant Major of the Army",
  w1: "Warrant officer 1",
  w2: "Chief warrant officer 2",
  w3: "Chief warrant officer 3",
  w4: "Chief warrant officer 4",
  w5: "Chief warrant officer 5",
  o1: "Second lieutenant",
  o2: "First lieutenant",
  o3: "Captain",
  o4: "Major",
  o5: "Lieutenant colonel",
  o6: "Colonel",
  o7: "Brigadier general",
  o8: "Major general",
  o9: "Lieutenant general",
  o10: "General",
};
const common =
  "Adjutant General|Air Defense Artillery|Armor|Aviation|Cavalry|Chemical|Civil Affairs|Engineer|Field Artillery|Finance|Infantry|Inspector General|Judge Advocate|Medical|Military Intelligence|Military Police|Ordnance|Psychological Operations|Quartermaster|Signal|Special Forces|Transportation";
const extra = {
  enlisted:
    "Acquisition Corps|Chaplains Assistant|Cyber|Musician|Public Affairs",
  officer:
    "Buddhist Chaplain|Hindu Chaplain|Muslim Chaplain|Christian Chaplain|Cyber|Dental|General Staff|Jewish Chaplain|Logistics|Medical Service|Medical Specialist|National Guard Bureau|Nurse|Staff Specialist|Veterinarian",
};
export function enlistedGrade(grade) {
  return !/^[wo]\d+$/.test(grade);
}
export function qualificationAvailability(variant, grade) {
  const coat = variant.endsWith("A");
  const enlisted = enlistedGrade(grade);
  return { enlisted, coat, marksmanship: coat && enlisted, serviceStripes: coat && enlisted, officerBraid: coat && !enlisted };
}
const general = (grade) => /^o(?:[789]|10)$/.test(grade);
export const permitsShoulderDUI = (selection) =>
  !general(selection?.grade) && selection?.grade !== "sma";
const branchKey = (name) => name.toLowerCase().replaceAll(" ", "-");
export function branchChoices(grade) {
  if (grade === "sma") return [];
  const names = (
    common +
    "|" +
    extra[enlistedGrade(grade) ? "enlisted" : "officer"]
  )
    .split("|")
    .sort();
  if (grade.startsWith("w"))
    return names.filter((n) => !n.endsWith("Chaplain"));
  if (grade === "csm" || grade === "sgm") names.push("Command Sergeant Major");
  if (enlistedGrade(grade)) names.push("Basic trainee");
  return names;
}
export function normalizeServiceDevices(saved = {}) {
  const grade = Object.hasOwn(grades, saved?.grade) ? saved.grade : "sgt";
  const choices = branchChoices(grade);
  return {
    grade,
    branch:
      saved?.branch === "" || !choices.length
        ? ""
        : choices.includes(saved?.branch)
        ? saved.branch
        : general(grade)
        ? ""
        : "Infantry",
  };
}
const enlistedPayGrades = {
  pv1: 1,
  pv2: 2,
  pfc: 3,
  spc: 4,
  cpl: 4,
  sgt: 5,
  ssg: 6,
  sfc: 7,
  msg: 8,
  "1sg": 8,
  sgm: 9,
  csm: 9,
  sma: 9,
};
export function rankLabel(id) {
  const pay = enlistedGrade(id)
    ? "E-" + enlistedPayGrades[id]
    : id[0].toUpperCase() + "-" + id.slice(1);
  return pay + " " + grades[id];
}
export function populateGradeOptions(select, placeholder = false) {
  select.replaceChildren();
  if (placeholder) select.add(new Option("Select pay grade", ""));
  for (const [label, test] of [
    ["Enlisted", enlistedGrade],
    ["Warrant officers", (g) => g.startsWith("w")],
    ["Commissioned officers", (g) => g.startsWith("o")],
  ]) {
    const group = document.createElement("optgroup");
    group.label = label;
    for (const id of Object.keys(grades))
      if (test(id)) group.append(new Option(rankLabel(id), id));
    select.append(group);
  }
}
export function mountServiceDevices(container, saved, onChange) {
  let state = normalizeServiceDevices(saved);
  function select(id, name) {
    const label = document.createElement("label"),
      input = document.createElement("select");
    label.textContent = name;
    label.htmlFor = id;
    input.id = id;
    container.append(label, input);
    return input;
  }
  const grade = select("service-grade", "Pay grade and rank"),
    branch = select("service-branch", "Branch or appointment");
  populateGradeOptions(grade);
  function refresh() {
    grade.value = state.grade;
    branch.replaceChildren(new Option("None selected", ""));
    for (const name of branchChoices(state.grade))
      branch.append(
        new Option(
          name === "Chaplains Assistant"
            ? "Religious affairs specialist"
            : name,
          name
        )
      );
    branch.value = state.branch;
    branch.disabled = state.grade === "sma";
  }
  grade.onchange = () => {
    state = normalizeServiceDevices({ ...state, grade: grade.value });
    refresh();
    onChange(state);
  };
  branch.onchange = () => {
    state = { ...state, branch: branch.value };
    onChange(state);
  };
  refresh();
  return state;
}
const artCache = new Map(),
  surfaceCache = new WeakMap();
const fileBase = () => new URL("./devices/", document.baseURI);
function loadDevice(key) {
  if (!artCache.has(key))
    artCache.set(
      key,
      artwork(
        new URL(key + (key.startsWith("metal-") ? ".svg" : ".png"), fileBase())
          .href
      ).catch((e) => {
        artCache.delete(key);
        throw e;
      })
    );
  return artCache.get(key);
}
// Project the binding mesh into local right / up / outward axes for the selected panel.
function surface(mesh, axes) {
  let cache = surfaceCache.get(mesh);
  if (!cache) {
    cache = new Map();
    surfaceCache.set(mesh, cache);
  }
  const key = axes.join(",");
  if (!cache.has(key)) {
    const position = mesh.position.map((_, i) => {
      const axis = axes[i % 3];
      return Math.sign(axis) * mesh.position[i - (i % 3) + Math.abs(axis) - 1];
    });
    cache.set(key, { position, index: mesh.index });
  }
  return cache.get(key);
}
function world(p, axes) {
  const out = [0, 0, 0];
  axes.forEach((a, j) => {
    out[Math.abs(a) - 1] = Math.sign(a) * p[j];
  });
  return out;
}
const ratio = (a) => (a.x1 - a.x0) / (a.y1 - a.y0);
function decal(
  mesh,
  art,
  axes,
  x,
  y,
  width,
  height,
  angle = 0,
  wrap = false,
  mirror = false,
  frame = null
) {
  const m = surface(mesh, axes),
    f = frame ?? tangentMount(m, x, y, width, height);
  if (!f) return null;
  const position = [],
    uv = [],
    normal = [],
    index = [];
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const cols = 8,
    rows = wrap === "crown" ? 20 : 4;
  const grid = wrap
    ? Array.from({ length: rows + 1 }, (_, j) =>
        Array.from({ length: cols + 1 }, (_, i) =>
          depthAt(
            m,
            x + (i / cols - 0.5) * width,
            y + (j / rows - 0.5) * height
          )
        )
      )
    : null;
  function wrapped(u, v) {
    const i = Math.min(cols - 1, Math.max(0, Math.floor(u * cols))),
      j = Math.min(rows - 1, Math.max(0, Math.floor(v * rows)));
    const corners = [
      grid[j][i],
      grid[j][i + 1],
      grid[j + 1][i],
      grid[j + 1][i + 1],
    ];
    if (corners.some((z) => z === null)) return null;
    const a = u * cols - i,
      b = v * rows - j;
    return (
      (1 - b) * ((1 - a) * corners[0] + a * corners[1]) +
      b * ((1 - a) * corners[2] + a * corners[3])
    );
  }
  for (const [left, right, py] of art.spans)
    for (let start = left; start < right; ) {
      const end = wrap ? Math.min(start + 8, right) : right,
        base = position.length / 3;
      for (const [px, row] of [
        [start, py + 1],
        [end, py + 1],
        [end, py],
        [start, py],
      ]) {
        const u = (px - art.x0) / (art.x1 - art.x0),
          v = 1 - (row - art.y0) / (art.y1 - art.y0);
        const dx = (u - 0.5) * width * (mirror ? -1 : 1),
          dy = (v - 0.5) * height;
        const p = f.center.map(
          (val, i) =>
            val +
            (dx * c - dy * s) * f.right[i] +
            (dx * s + dy * c) * f.up[i] +
            0.7 * f.normal[i]
        );
        if (grid) {
          const z = wrapped(u, v);
          if (z !== null) {
            p[0] = x + dx;
            p[1] = y + dy;
            p[2] = z + (wrap === "crown" ? 2 : 1.4);
          }
        }
        position.push(...world(p, axes));
        normal.push(...world(f.normal, axes));
        uv.push(px / art.w, row / art.h);
      }
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      start = end;
    }
  return {
    position: new Float32Array(position),
    normal: new Float32Array(normal),
    uv: new Float32Array(uv),
    index: new Uint32Array(index),
  };
}
// The pin-on badge is rigid. Find the foremost fabric under its rectangular
// footprint, including triangle edges that cross the footprint between vertices.
export function clearBadgeSurface(badge, coat, clearance = 0.7) {
  const p = badge.position, [nx, ny, nz] = badge.normal;
  if (!p.length || nz <= 0) return;
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    left = Math.min(left, p[i]); right = Math.max(right, p[i]);
    bottom = Math.min(bottom, p[i+1]); top = Math.max(top, p[i+1]);
  }
  const boundaries = [[0,left,1],[0,right,-1],[1,bottom,1],[1,top,-1]];
  const surface = coat.position;
  let lift = 0;
  for (let i = 0; i < coat.index.length; i += 3) {
    const a = 3*coat.index[i], b = 3*coat.index[i+1], c = 3*coat.index[i+2];
    if (Math.max(surface[a],surface[b],surface[c]) < left ||
        Math.min(surface[a],surface[b],surface[c]) > right ||
        Math.max(surface[a+1],surface[b+1],surface[c+1]) < bottom ||
        Math.min(surface[a+1],surface[b+1],surface[c+1]) > top) continue;
    let poly = [a,b,c].map(k => surface.subarray(k,k+3));
    for (const [axis, bound, sign] of boundaries) {
      const clipped = [];
      for (let j = 0; j < poly.length; j++) {
        const u = poly[j], v = poly[(j+1)%poly.length];
        const inside = (u[axis]-bound)*sign >= 0;
        if (inside) clipped.push(u);
        if (inside !== ((v[axis]-bound)*sign >= 0)) {
          const t = (bound-u[axis])/(v[axis]-u[axis]);
          clipped.push([0,1,2].map(k => u[k]+t*(v[k]-u[k])));
        }
      }
      poly = clipped;
    }
    for (const [x,y,z] of poly) {
      const plane = p[2] - (nx*(x-p[0]) + ny*(y-p[1]))/nz;
      lift = Math.max(lift, z + clearance - plane);
    }
  }
  for (let k = 2; k < p.length; k += 3) p[k] += lift;
}
// Named registration points on the current four fitted assets. Re-survey when replacing any mesh.
const branchHeightInches = {
  "Adjutant General": 1,
  "Air Defense Artillery": 1.125,
  Armor: 13 / 16,
  Cavalry: 11 / 16,
  "Civil Affairs": 1,
  Cyber: 13 / 16,
  Engineer: 11 / 16,
  "Field Artillery": 13 / 16,
  Finance: 0.75,
  Infantry: 0.75,
  "Inspector General": 0.75,
  "Judge Advocate": 11 / 16,
  Logistics: 1,
  Medical: 1,
  "Medical Service": 1,
  "Medical Specialist": 1,
  "Military Intelligence": 1.25,
  "Military Police": 0.75,
  "National Guard Bureau": 0.75,
  Nurse: 1,
  Dental: 1,
  Ordnance: 1,
  "Psychological Operations": 1,
  Quartermaster: 0.75,
  Signal: 0.875,
  "Special Forces": 0.75,
  "Staff Specialist": 13 / 16,
  Transportation: 1,
  Veterinarian: 1,
  "General Staff": 1,
  "Christian Chaplain": 1,
  "Jewish Chaplain": 1,
};
function branchSize(branch, enlisted) {
  if (enlisted) return { height: 25.4, width: 25.4 };
  if (branch === "Aviation") return { width: 28.575 };
  if (branch === "Chemical") return { width: 46.0375 };
  return { height: (branchHeightInches[branch] ?? 1) * 25.4 };
}
export const garment = {
  MA: {
    seam: 213,
    button: 113,
    z: -25,
    notch: [70, 1430],
    sleeve: 1268,
    ssiSeam: 1425,
  },
  FA: {
    seam: 195,
    button: 103,
    z: -25,
    notch: [58, 1403],
    sleeve: 1235,
    ssiSeam: 1388,
  },
  MB: { seam: 209, button: 108, z: -23, sleeve: 1332 },
  FB: { seam: 187, button: 94, z: -20, sleeve: 1295 },
};
function shoulderLength(grade) {
  if (general(grade)) return 19.05 * (Number(grade.slice(1)) - 6);
  if (grade === "o6") return 19.05;
  if (["o4", "o5"].includes(grade)) return 28.575;
  return grade === "o3" ? 25.4 : 9.525;
}
export function shoulderDUICenter(variant, selection) {
  const g = garment[variant],
    grade = selection?.grade ?? "sgt";
  const outer = enlistedGrade(grade)
    ? g.seam
    : g.seam - 15.875 - shoulderLength(grade);
  return (outer + g.button) / 2;
}
export async function buildServiceDevices(
  parts,
  variant,
  cap,
  selection,
  options = {}
) {
  const { grade, branch } = normalizeServiceDevices(selection),
    enlisted = enlistedGrade(grade);
  const chaplain = branch.endsWith("Chaplain");
  const coat = variant.endsWith("A"),
    female = variant.startsWith("F"),
    g = garment[variant],
    jobs = [];
  const front = [1, 2, 3],
    cape = "Garrison cap";
  function add(
    part,
    key,
    axes,
    x,
    y,
    { width, height, angle, wrap, art, mirror = false, turn = false } = {}
  ) {
    if (!parts[part]) return;
    jobs.push(
      (async () => {
        const a = art ?? (await loadDevice(key));
        const w = width ?? height * ratio(a),
          h = height ?? width / ratio(a);
        const m = decal(
          parts[part],
          a,
          axes,
          x,
          y,
          w,
          h,
          (angle ?? 0) + (turn ? Math.PI / 2 : 0),
          wrap,
          mirror,
          part === cape ? parts[part].curtainDatum?.frame : null
        );
        if (!m) return null;
        return { mesh: m, image: a.image, key, part, axes };
      })()
    );
  }
  function addCasting(part, key, axes, x, y, dims) {
    if (!parts[part]) return;
    const frame =
      parts[part].curtainDatum?.frame ??
      ((width, height) =>
        tangentMount(surface(parts[part], axes), x, y, width, height));
    jobs.push(
      mountedCasting("collar-castings/" + key, frame, {
        part,
        axes,
        key,
        ...dims,
      })
    );
  }
  const q = options.qualifications;
  if (q) {
    jobs.push(sleeveDevices(parts.Coat, variant, enlisted, q));
    const marks = options.marks,
      rows = Math.ceil((options.ribbonCount ?? 0) / 3);
    const pocketX = variant === "FB" ? Math.abs(marks[1][0]) : marks[0][0];
    const top =
      variant === "FB"
        ? marks[0][1] - 50.8
        : marks[0][1] + (rows ? (coat ? 3.175 : 6.35) + rows * 9.525 : 0);
    async function badge(file, title, width, edge, above) {
      const url = new URL(
        "./qualifications/" + file + ".webp",
        document.baseURI
      ).href;
      if (!artCache.has(url))
        artCache.set(
          url,
          artwork(url).catch((e) => {
            artCache.delete(url);
            throw e;
          })
        );
      const art = await artCache.get(url),
        height = width / ratio(art);
      const mesh = decal(
        parts.Coat,
        art,
        front,
        pocketX,
        edge + ((above ? 1 : -1) * height) / 2,
        width,
        height
      );
      let projectedHeight = height;
      if (mesh) {
        let low = Infinity,
          high = -Infinity;
        for (let k = 1; k < mesh.position.length; k += 3) {
          low = Math.min(low, mesh.position[k]);
          high = Math.max(high, mesh.position[k]);
        }
        const shift = edge - (above ? low : high);
        projectedHeight = high - low;
        for (let k = 1; k < mesh.position.length; k += 3)
          mesh.position[k] += shift;
        clearBadgeSurface(mesh, parts.Coat);
      }
      return {
        height: projectedHeight,
        item: mesh && {
          mesh,
          image: art.image,
          key: file,
          part: "Coat",
          title,
          axes: front,
          single: true,
          rough: 0.46,
        },
      };
    }
    if (q.skill) {
      const [title, width] = skills[q.skill];
      jobs.push(
        badge(
          "badge_" + q.skill + "badge",
          title,
          width,
          top + 6.35,
          true
        ).then((r) => r.item)
      );
    }
    if (q.level && qualificationAvailability(variant,grade).marksmanship)
      jobs.push(
        (async () => {
          const topEdge = marks[0][1] - 3.175;
          const base = await badge(
            "badge_marksmanship-" + q.level.toLowerCase() + "-badge",
            q.level + " qualification",
            25.4,
            topEdge,
            false
          );
          const pieces = [base.item];
          let edge = topEdge - base.height;
          for (const clasp of [q.clasp, q.second, q.third].filter(Boolean)) {
            const bar = await badge(
              "clasp_" + clasp,
              clasps[clasp] + " clasp",
              25.4,
              edge,
              false
            );
            pieces.push(bar.item);
            edge -= bar.height;
          }
          return pieces;
        })()
      );
  }
  const selected = options.selectedInsignia ?? [];
  const selectedKind = (k) => selected.find((it) => it.record.kind === k);
  for (const side of [-1, 1]) {
    const sideAxes = [-3 * side, 2, side],
      topAxes = [3 * side, -side, 2];
    if (coat) {
      const [notchX, notchY] = g.notch,
        theta = -side * 0.43;
      const us = "u-s-letters-" + (enlisted ? "enlisted" : "officer");
      if (!enlisted || side === -1 || branch === "Basic trainee") {
        addCasting(
          "Coat",
          us,
          front,
          side * (notchX - 4),
          notchY + (enlisted ? 38.1 : 21.43125),
          {
            ...(enlisted ? { width: 25.4, height: 25.4 } : { height: 11.1125 }),
            angle: theta,
          }
        );
      }
      if (grade === "sma") {
        const mount = { width: 25.4, height: 25.4 };
        if (side === 1)
          addCasting(
            "Coat",
            "sma-device",
            front,
            side * (notchX - 4),
            notchY + 38.1,
            {
              ...mount,
              angle: theta,
            }
          );
        addCasting(
          "Coat",
          "sma-device",
          topAxes,
          side * g.z,
          -shoulderDUICenter(variant, selection),
          mount
        );
      }
      if (branch && branch !== "Basic trainee" && (!enlisted || side === 1)) {
        addCasting(
          "Coat",
          branchKey(branch) + "-" + (enlisted ? "enlisted" : "officer"),
          front,
          side * (notchX - (enlisted ? 4 : 10)),
          notchY + (enlisted ? 38.1 : 21.43125 - 31.75),
          { ...branchSize(branch, enlisted), angle: theta }
        );
      }
    }
    if (enlisted && grade !== "pv1") {
      const key = "sleeve-" + grade,
        art = await loadDevice(key),
        width = female ? 63.5 : grade === "spc" ? 73.025 : 76.2,
        height = width / ratio(art);
      let y = g.sleeve;
      const ssi = side === 1 && coat && selectedKind("SSI");
      if (ssi) {
        const h =
          ssi.record.heightMm ||
          (ssi.record.widthMm ? ssi.record.widthMm / ratio(ssi.art) : 68);
        y = Math.min(y, g.ssiSeam - 12.7 - h - 12.7 - height / 2);
      }
      add("Coat", key, sideAxes, -side * g.z, y, {
        art,
        width,
        height,
        wrap: true,
      });
    } else if (!enlisted && coat) {
      const length = shoulderLength(grade),
        multistar = general(grade);
      const out = multistar
        ? (g.seam + g.button) / 2
        : g.seam - 15.875 - length / 2;
      const across = grade.startsWith("w")
        ? 28.575
        : grade === "o6"
        ? 38.1
        : multistar
        ? 19.05
        : 25.4;
      const f = tangentMount(
        surface(parts.Coat, topAxes),
        side * g.z,
        -out,
        across,
        length
      );
      if (f)
        jobs.push(
          mountedCasting("cap-grades/" + grade, f, {
            part: "Coat",
            axes: topAxes,
            key: "metal-" + grade,
            angle:
              grade.startsWith("w") ||
              ["o1", "o2", "o3"].includes(grade) ||
              multistar
                ? Math.PI / 2
                : 0,
            mirror: grade === "o6" && side === 1,
          })
        );
    } else if (!enlisted) {
      const sex = female && !general(grade) ? "f" : "m",
        key = sex + "mark-" + grade;
      // Keep the cloth slide on the shoulder ridge, inboard of the sleeve head.
      // The shirt fits have different fore/aft shoulder positions.
      const outer = female ? 180 : 184;
      const inner = female ? 93 : 91;
      const length = outer - inner;
      const shape = await loadDevice(key);
      const art = sex === "f" ? await loadDevice("mmark-" + grade) : shape;
      const canvas = document.createElement("canvas");
      canvas.width = art.image.width; canvas.height = art.image.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(art.image, 0, 0);
      const pixelsPerMm = (art.y1-art.y0)*canvas.height/art.h/length;
      const bottom = art.y1*canvas.height/art.h;
      // DA Pam 670-1, 21-8a(2). Place the silver stripe below the grade.
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = "#c4c4bb";
      ctx.fillRect(0, bottom-6.35*pixelsPerMm, canvas.width, 3.175*pixelsPerMm);
      const width = length*ratio(shape);
      const shirt = surface(parts.Coat,topAxes);
      const frame = tangentMount(shirt,side*(female?-56:-14),
        -(inner+outer)/2,width,length);
      if (frame) {
        const model = shoulderSlide(frame,topAxes,length,width,art,(x,y)=>depthAt(shirt,x,y));
        jobs.push({part:"Coat",axes:topAxes,key,mesh:model.slide,image:canvas,rough:.92});
        jobs.push({part:"Coat",axes:topAxes,key:"shirt-epaulette",title:"Shirt epaulette",
          mesh:model.strap,material:{color:[.56,.43,.29],rough:.95}});
        jobs.push({part:"Coat",axes:topAxes,key:"shirt-epaulette-button",title:"Epaulette button",
          mesh:model.button,material:{color:[.34,.26,.17],rough:.62}});
      }
    }
  }
  // AD 2025-18, enclosure, para 2h. A pocketless overblouse uses the corresponding chest position.
  if (!coat && chaplain && options.marks) {
    const left = options.marks[0],
      branchDatumY = female ? left[1] - 50.8 : left[1];
    addCasting(
      "Coat",
      branchKey(branch) + "-officer",
      front,
      left[0],
      branchDatumY + 12.7,
      { height: 25.4 }
    );
  }
  if (cap === cape && parts[cape]) {
    const mesh = parts[cape],
      p = mesh.position;
    let minY = Infinity;
    for (let i = 1; i < p.length; i += 3) minY = Math.min(minY, p[i]);
    // Front crease is surveyed on the curtain at device height. Its lower edge slants up toward the face.
    const y = minY + 52,
      axes = [-3, 2, 1];
    let front = -Infinity;
    for (let k = 0; k < mesh.index.length; k += 3) {
      for (let j = 0; j < 3; j++) {
        const a = 3 * mesh.index[k + j],
          b = 3 * mesh.index[k + ((j + 1) % 3)],
          dy = p[b + 1] - p[a + 1];
        if (!dy) continue;
        const t = (y - p[a + 1]) / dy;
        if (t >= 0 && t <= 1)
          front = Math.max(front, p[a + 2] + t * (p[b + 2] - p[a + 2]));
      }
    }
    const x = mesh.curtainDatum?.x ?? 25.4 - front,
      mountY = mesh.curtainDatum?.y ?? y;
    if (grade === "sma") {
      addCasting(cape, "sma-device", axes, x, mountY, {
        width: 25.4,
        height: 25.4,
      });
    } else if (enlisted) {
      const dui = selectedKind("DUI");
      if (dui)
        add(cape, dui.record.id, axes, x, mountY, {
          art: dui.art,
          height:
            dui.record.heightMm ||
            (dui.record.widthMm ? dui.record.widthMm / ratio(dui.art) : 26),
        });
    } else if (chaplain) {
      addCasting(
        cape,
        branchKey(branch) + "-officer",
        axes,
        x,
        mountY,
        branchSize(branch, false)
      );
    } else {
      const frame =
        mesh.curtainDatum?.frame ??
        tangentMount(surface(mesh, axes), x, mountY, 25.4, 25.4);
      if (frame)
        jobs.push(capGrade(grade, frame, mesh.curtainDatum?.starFrames));
    }
  }
  if (cap === "Service cap" && options.serviceCapCleared && parts[cap]) {
    const key =
      "service-cap-" +
      (grade === "sma" ? "sma" : enlisted ? "enlisted" : "officer");
    // The visible visor projects beyond the cap crown. Pin on the front band above the visor.
    const capY = female ? 1673 : 1730;
    jobs.push(serviceCapCasting(parts[cap], key, capY + 17));
  }
  return (await Promise.all(jobs)).flat().filter(Boolean);
}

// Stamp the back against a sampled front crown. Keep the pin rigid in cap space during head motion.
const patinas = new Map();
async function serviceCapCasting(crown, key, centerY) {
  const frame = {
    center: [0, 0, 0],
    right: [1, 0, 0],
    up: [0, 1, 0],
    normal: [0, 0, 1],
  };
  const items = await mountedCasting("collar-castings/" + key, frame, {
    part: "Service cap",
    axes: [1, 2, 3],
    key,
  });
  const cell = 3,
    depths = new Map();
  function depth(i, j) {
    const id = i + "," + j;
    if (!depths.has(id))
      depths.set(id, depthAt(crown, i * cell, centerY + j * cell));
    return depths.get(id);
  }
  if (!patinas.has(key))
    patinas.set(
      key,
      fetch("./collar-castings/" + key + "-patina.webp")
        .then((r) => {
          if (!r.ok) throw Error("Missing patina");
          return r.blob();
        })
        .then((b) => createImageBitmap(b))
        .catch((e) => {
          patinas.delete(key);
          throw e;
        })
    );
  const patina = await patinas.get(key);
  for (const item of items) {
    const mesh = item.mesh;
    item.finishMap = patina;
    const p = mesh.position,
      n = mesh.normal;
    let w = 0,
      h = 0;
    for (let k = 0; k < p.length; k += 3) {
      w = Math.max(w, 2 * Math.abs(p[k]));
      h = Math.max(h, 2 * Math.abs(p[k + 1]));
    }
    mesh.uv = new Float32Array((2 * p.length) / 3);
    for (let k = 0; k < p.length; k += 3) {
      mesh.uv[(2 * k) / 3] = 0.5 + p[k] / w;
      mesh.uv[(2 * k) / 3 + 1] = 0.5 - p[k + 1] / h;
      const x = p[k] / cell,
        y = p[k + 1] / cell,
        i = Math.floor(x),
        j = Math.floor(y),
        u = x - i,
        v = y - j;
      const samples = [
        depth(i, j),
        depth(i + 1, j),
        depth(i, j + 1),
        depth(i + 1, j + 1),
      ];
      const fallback =
        samples.find(Number.isFinite) ?? depth(0, j) ?? depth(0, 0);
      const [a, b, c, d] = samples.map((t) => t ?? fallback);
      const z = (1 - v) * ((1 - u) * a + u * b) + v * ((1 - u) * c + u * d);
      const sx = ((1 - v) * (b - a) + v * (d - c)) / cell,
        sy = ((1 - u) * (c - a) + u * (d - b)) / cell;
      p[k + 1] += centerY;
      p[k + 2] += z + 0.45;
      const nx = n[k] - sx * n[k + 2],
        ny = n[k + 1] - sy * n[k + 2],
        nz = n[k + 2],
        len = Math.hypot(nx, ny, nz) || 1;
      n[k] = nx / len;
      n[k + 1] = ny / len;
      n[k + 2] = nz / len;
    }
  }
  return items;
}
