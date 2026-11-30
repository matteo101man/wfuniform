import { garrisonCap } from "./garrison.js";
import { fittedNeck } from "./collar.js";
import { readStudio, fitMesh, depthAt } from "./garment.js";
const cache = new Map();
export async function source(name) {
  if (!cache.has(name))
    cache.set(
      name,
      (async () => {
        const r = await fetch("./studio/" + name + ".glb");
        if (!r.ok) throw Error("Missing " + name);
        const asset = await readStudio(await r.arrayBuffer());
        const options = {
          resizeWidth: ["pt-shorts","pt-pants","pt-jacket"].includes(name) ? 2048 : 1024,
          resizeHeight: ["pt-shorts","pt-pants","pt-jacket"].includes(name) ? 2048 : 1024,
          resizeQuality: "high",
        };
        const texture =
          name === "service"
            ? await (await fetch("./studio/service-cloth.jpg")).blob()
            : asset.image;
        asset.bitmap = await createImageBitmap(texture, options);
        return asset;
      })().catch((e) => {
        cache.delete(name);
        throw e;
      })
    );
  return cache.get(name);
}
export const profiles = {
  MA: {
    top: "coat",
    fit: [-90, [572, 664, 270], [0, 1201, 0]],
    marks: [
      [106, 1346],
      [-105.5, 1347],
      [-105.5, 1316],
      [-170, 1343],
      [-41, 1344],
    ],
  },
  MB: {
    top: "issue-mshirt",
    fit: [-90, [575, 565, 255], [0, 1244, 0]],
    marks: [
      [95, 1322],
      [-80.7, 1322],
      [-79.0, 1292],
      [-137.7, 1318],
      [-23.7, 1321],
    ],
  },
  FA: {
    top: "issue-fcoat",
    fit: [-90, [514, 650, 249], [0, 1170, 0]],
    marks: [
      [91, 1336],
      [-84.3, 1335],
      [-92.8, 1295],
      [-133.3, 1339],
      [-35.3, 1331],
    ],
  },
  FB: {
    top: "issue-fshirt",
    fit: [-90, [506, 581, 237], [0, 1205, 0]],
    marks: [
      [93, 1373],
      [-90, 0],
      [0, 1335],
    ],
  },
};
const clamp = (v) => Math.min(1, Math.max(0, v));
// The Studio cap has a fused raised enlisted disk. Continue the adjacent crown
// across its footprint before fitting either interchangeable cap device.
function clearServiceFront(mesh, centerY, centerZ) {
  const p = mesh.position,
    n = mesh.normal;
  const rows = [];
  for (let y = 5; y <= 40; y++) {
    const points = [-27, -22, 22, 27].map((x) => depthAt(mesh, x, centerY + y));
    const [a, b, c, d] = points;
    if (points.includes(null)) return;
    rows[y] = [
      (b + c) / 2,
      (c - b) / 44,
      (a + d - b - c) / 2 / (27 * 27 - 22 * 22),
    ];
  }
  function crown(x, y) {
    const row = rows[Math.max(5, Math.min(40, Math.round(y)))];
    return row[0] + row[1] * x + row[2] * (x * x - 22 * 22);
  }
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i],
      y = p[i + 1] - centerY;
    if (Math.abs(x) > 23 || y < 6 || y > 39 || p[i + 2] < centerZ + 75)
      continue;
    const w =
      clamp((23 - Math.abs(x)) / 4) * clamp((y - 6) / 3) * clamp((39 - y) / 4);
    p[i + 2] += w * (crown(x, y) - p[i + 2]);
    const v = [
      (crown(x - 1, y) - crown(x + 1, y)) / 2,
      (crown(x, y - 1) - crown(x, y + 1)) / 2,
      1,
    ];
    const len = Math.hypot(...v);
    for (let k = 0; k < 3; k++) n[i + k] += w * (v[k] / len - n[i + k]);
  }
}
// Shape the fitted shirt around the waist and upper arms. Keep the pocket
// landmarks fixed in x/y so mounted devices still follow the pocket seams.
// Sample the fitted waistband all the way around. The fly and back rise can
// reach different heights, especially on the slacks.
function waistband(trousers) {
  const bins = 48, tau = Math.PI*2;
  const top = Array(bins).fill(-Infinity), radius = Array(bins).fill(0);
  const p = trousers.position;
  const bin = (x,z) => Math.floor((Math.atan2(z,x)/tau+1)*bins)%bins;
  for(let i=0;i<p.length;i+=3){
    const j=bin(p[i],p[i+2]);
    top[j]=Math.max(top[j],p[i+1]);
  }
  for(let i=0;i<p.length;i+=3){
    const j=bin(p[i],p[i+2]);
    if(p[i+1]>top[j]-18) radius[j]=Math.max(radius[j],Math.hypot(p[i],p[i+2]));
  }
  const smoothBins = a => a.map((v,j)=>(a[(j+bins-1)%bins]+2*v+a[(j+1)%bins])/4);
  const heights=smoothBins(top), radii=smoothBins(radius);
  return (x,z)=>{
    const f=((Math.atan2(z,x)/tau+1)*bins-.5+bins)%bins;
    const i=Math.floor(f), j=(i+1)%bins, t=f-i;
    return [heights[i]*(1-t)+heights[j]*t,radii[i]*(1-t)+radii[j]*t];
  };
}
function fitServiceShirt(mesh, female, trousers) {
  const waistAt = waistband(trousers);
  const chestY = female ? 1290 : 1325;
  const smooth = v => { const t = clamp(v); return t*t*(3-2*t); };
  function drape(x, y, z) {
    const side = Math.abs(x);
    const torso = 1 - smooth((side - 145) / 45);
    const waist = Math.exp(-((y - (female ? 1065 : 1090)) ** 2) / 16000);
    const chest = Math.exp(-((y - chestY) ** 2) / 11500);
    const cuff = smooth((side - (female ? 152 : 172)) / 75)
      * smooth((chestY + 125 - y) / 130);
    const front = smooth((z + 22) / 75);
    const point = [
      x * (1 - .095 * waist * torso) - Math.sign(x) * cuff * (female ? 14 : 23),
      y - cuff * (female ? 16 : 24),
      z * (1 - .085 * waist * torso)
        + torso * chest * (front * (female ? 15 : 19) - (1-front)*4),
    ];
    if (y < (female ? 1070 : 1090)) {
      const [rim,radius] = waistAt(point[0],point[2]);
      const r = Math.hypot(point[0],point[2]);
      if (female) {
        // The overblouse hangs outside the slacks. Give its lower panels
        // enough ease to clear the waistband and hips down to the free hem.
        const ease = smooth((rim+55-y)/82);
        point[0] *= 1+.14*ease;
        point[2] *= 1+.22*ease;
        return point;
      }
      const blend = smooth((rim+88-y)/87);
      // Preserve the spacing and normals of adjacent folds as they narrow.
      // Projecting every fold to one radius produces coincident shirt faces.
      const inner = radius*.89, span = Math.max(1,radius*.095);
      const excess = Math.max(0,r-inner);
      const tucked = Math.min(r,inner) + span*excess/(span+excess);
      const scale = 1-blend*(1-tucked/Math.max(.001,r));
      point[0] *= scale; point[2] *= scale;
    }
    return point;
  }
  const p = mesh.position, n = mesh.normal;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i+1], z = p[i+2], point = drape(x,y,z);
    // Transform the authored smooth normals by the inverse-transpose Jacobian.
    const dx = drape(x+.1,y,z), dy = drape(x,y+.1,z), dz = drape(x,y,z+.1);
    const axes = [dx,dy,dz].map(a => a.map((v,k) => (v-point[k])*10));
    const normal = [0,0,0];
    for (let axis=0; axis<3; axis++) {
      const a = axes[(axis+1)%3], b = axes[(axis+2)%3];
      for (let k=0; k<3; k++) {
        const u=(k+1)%3, v=(k+2)%3;
        normal[k] += n[i+axis]*(a[u]*b[v]-a[v]*b[u]);
      }
    }
    const length = Math.hypot(...normal) || 1;
    p.set(point,i); n.set(normal.map(v=>v/length),i);
  }
}
export async function ensemble(key) {
  const female = key[0] === "F",
    profile = profiles[key],
    capY = female ? 1668 : 1725;
  const specs = [
    ["Coat", profile.top, profile.fit],
    [
      "Trousers",
      female ? "issue-slacks" : "trousers",
      [
        -90,
        [female ? 340 : 340, female ? 930 : 950, 217],
        [0, female ? 535 : 544, 0],
      ],
    ],
    [
      "Mannequin",
      female ? "female-rig" : "rigged",
      [
        -90,
        [female ? 475 : 520, female ? 1712 : 1768, female ? 221 : 239],
        [0, female ? 856 : 884, 0],
      ],
    ],
    [
      "Service cap",
      "service",
      [-90, [210, 108, 250], [0, capY + 5, female ? -21 : 10]],
    ],
    ["Shoes", "oxford", [-131.36, [108, 100, 277], [80, 50, 43]]],
  ];
  if (key === "FA")
    specs.push([
      "Underblouse",
      "issue-fshirt",
      [-90, [411, 491, 210], [0, 1240, -12]],
    ]);
  const fitted = await Promise.all(
    specs.map(async ([part, file, fit]) => {
      const m = fitMesh(await source(file), fit);
      return [part, { ...m, file }];
    })
  );
  const parts = Object.fromEntries(fitted);
  const cap = garrisonCap(female);
  if (!cache.has(cap.file))
    cache.set(
      cap.file,
      fetch("./studio/garrison-cloth.jpg")
        .then((r) => {
          if (!r.ok) throw Error("Missing cap cloth");
          return r.blob();
        })
        .then((blob) => createImageBitmap(blob))
        .catch((e) => {
          cache.delete(cap.file);
          throw e;
        })
    );
  cap.bitmap = await cache.get(cap.file);
  parts["Garrison cap"] = cap;
  clearServiceFront(parts["Service cap"], capY + 5, female ? -21 : 10);
  if (parts.Underblouse) {
    const m = parts.Underblouse;
    m.index = triangles(m, (x, y) => y > 1320 && Math.abs(x) < 96);
  }
  if (key.endsWith("A")) {
    const p = parts.Trousers.position;
    for (let i = 0; i < p.length; i += 3) {
      const t = clamp((p[i + 1] - (female ? 830 : 860)) / 65);
      p[i] *= 1 - 0.34 * t;
      p[i + 2] *= 1 - 0.44 * t;
    }
  }
  if (key.endsWith("B")) fitServiceShirt(parts.Coat, female, parts.Trousers);
  parts.Mannequin.dressed = fittedNeck(parts.Mannequin, key);
  return parts;
}
// Ease the covered torso and legs inside the garments, preserving a continuous neck and wrists.
function triangles(mesh, keep) {
  const p = mesh.position,
    idx = mesh.index,
    out = [];
  for (let i = 0; i < idx.length; i += 3) {
    let x = 0,
      y = 0,
      z = 0;
    for (let j = 0; j < 3; j++) {
      const k = idx[i + j] * 3;
      x += p[k] / 3;
      y += p[k + 1] / 3;
      z += p[k + 2] / 3;
    }
    if (keep(x, y, z, idx[i], idx[i + 1], idx[i + 2]))
      out.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  return Uint32Array.from(out);
}
export function poseBody(body, key, coverage, angle) {
  if (coverage.Coat && body.dressed) body = body.dressed;
  const p = body.position.slice(),
    n = body.normal.slice(),
    female = key[0] === "F",
    short = key[1] === "B",
    shoulder = female ? 1410 : 1450;
  const envelope = coverage.cap === "Garrison cap";
  const coveredCrown = new Uint8Array(p.length / 3);
  for (let i = 0; i < p.length; i += 3) {
    let x = p[i],
      y = p[i + 1],
      z = p[i + 2];
    const lateral = Math.abs(x);
    const armWeight = female && short ? body.armWeights?.[i/3] ?? 0 : 0;
    if (coverage.Coat) {
      const arm = female && short ? armWeight : clamp((lateral - 150) / 47),
        torso = clamp((shoulder + 38 - y) / 95) * clamp((y - 790) / 95);
      if (body.collarStart === undefined || i / 3 < body.collarStart)
        x *= 1 - 0.21 * torso * (1 - arm);
      if (body.collarStart === undefined || i / 3 < body.collarStart)
        z *= 1 - 0.42 * torso * (1 - arm);
      const wrist = arm * clamp((1320 - y) / 290) * clamp((y - 590) / 90);
      x += Math.sign(x) * wrist * (female ? 4 : 10);
      z += wrist * (short ? 8 : female ? -34 : 39);
    }
    if (coverage.Trousers && y < 1000 && lateral < 175 && armWeight < .5) {
      const t = clamp((1000 - y) / 110);
      x = (x - Math.sign(x) * 75) * (1 - t * 0.32) + Math.sign(x) * 75;
      z *= 1 - t * 0.45;
    }
    if (coverage.Shoes && y < 104) {
      const t = clamp((104 - y) / 34);
      x = x * (1 - 0.27 * t);
      z *= 1 - 0.4 * t;
      y += 8 * t;
    }
    if (envelope && y > (female ? 1550 : 1600)) {
      const dz = coverage.Coat ? (female ? -2 : key === "MB" ? 6 : -9) : 0;
      const drop = coverage.Coat ? (female ? 7 : 10) : 0;
      const cz = (female ? -28 : 16) + dz;
      const front = Math.cos(Math.atan2(x / (female ? 84 : 70), (z - cz) / 86));
      const band = (female ? 1614 : 1668) - drop + 12 * front;
      const t = clamp((y - band + 9) / 18);
      x *= 1 - 0.22 * t;
      z = cz + (z - cz) * (1 - 0.22 * t);
      coveredCrown[i / 3] = y > band + 9;
    } else if (coverage.cap && !envelope) {
      const band = female ? 1617 : 1674,
        t = clamp((y - band) / 45),
        cz = female ? -30 : 0;
      x *= 1 - 0.3 * t;
      z = cz + (z - cz) * (1 - 0.22 * t);
      y -= 10 * t;
    }
    const weight = body.skinned
      ? body.headWeights[i / 3]
      : clamp((y - 1470) / 65);
    const a = ((angle * Math.PI) / 180) * weight,
      c = Math.cos(a),
      s = Math.sin(a);
    p[i] = x * c + z * s;
    p[i + 1] = y;
    p[i + 2] = z * c - x * s;
    const nx = n[i],
      nz = n[i + 2];
    n[i] = nx * c + nz * s;
    n[i + 2] = nz * c - nx * s;
  }
  const index = triangles(body, (x, y, z, vertex, b, c) => {
    if (envelope && coveredCrown[vertex] && coveredCrown[b] && coveredCrown[c])
      return false;
    if (body.collarStart !== undefined && vertex >= body.collarStart)
      return true;
    const side = Math.abs(x);
    // An x-coordinate cut saws through the inside of the forearm. Preserve
    // the complete rigged limb across the hidden boundary inside the sleeve.
    if (female && short && coverage.Coat && y < 1290 &&
        [vertex,b,c].some(i => body.armWeights?.[i] > .45)) return true;
    if (coverage.Shoes && y < 78) return false;
    if (coverage.Trousers && y < (female ? 953 : 990) && side < 170)
      return false;
    if (!coverage.Coat) return true;
    if (side < 54 && y > (female ? 1360 : 1415)) return true;
    if (y > (female ? 1424 : 1468) && (side < 64 || y > (female ? 1508 : 1552)))
      return true;
    if (!(female && short) && side > 159 && y < (short ? (female ? 1275 : 1300) : female ? 902 : 962))
      return true;
    return y < (female ? 857 : 882);
  });
  return { ...body, position: p, normal: n, index };
}
