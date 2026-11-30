import { unitTokens, assignedInsignia } from "./profile-unit.js";
import { inchLabel } from "./inches.js";
import { depthAt, tangentMount } from "./garment.js";
import { vec3 } from "gl-matrix";
export async function artwork(url) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  const c = document.createElement("canvas");
  const size = Math.min(170, Math.max(image.naturalWidth, image.naturalHeight)),
    scale = size / Math.max(image.naturalWidth, image.naturalHeight);
  c.width = Math.max(1, Math.round(image.naturalWidth * scale));
  c.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = c.getContext("2d");
  ctx.drawImage(image, 0, 0, c.width, c.height);
  const pixels = ctx.getImageData(0, 0, c.width, c.height),
    data = pixels.data,
    w = c.width,
    h = c.height;
  // Trim transparent margins and border-connected neutral paper. Enclosed white enamel stays intact.
  const seen = new Uint8Array(w * h),
    queue = [];
  const transparent = data.some((value, i) => i % 4 === 3 && value < 40);
  const paper = (k) =>
    data[k * 4 + 3] < 50 ||
    (!transparent && [0, 1, 2].every((j) => data[k * 4 + j] > 244));
  const push = (k) => {
    if (k >= 0 && k < w * h && !seen[k] && paper(k)) {
      seen[k] = 1;
      queue.push(k);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    if (k % w) push(k - 1);
    if (k % w < w - 1) push(k + 1);
    push(k - w);
    push(k + w);
  }
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0;
  const spans = [];
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      const visible = (x) => !seen[y * w + x] && data[4 * (y * w + x) + 3] > 80;
      while (x < w && !visible(x)) x++;
      const a = x;
      while (x < w && visible(x)) x++;
      if (x > a) {
        spans.push([a, x, y]);
        x0 = Math.min(a, x0);
        x1 = Math.max(x, x1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
    }
  }
  if (!spans.length) throw Error("Empty artwork");
  const ratio = Math.min(
    /\.svg(?:$|[?#])/i.test(url) ? Infinity : 1,
    1024 / Math.max(image.naturalWidth, image.naturalHeight)
  );
  const texture = document.createElement("canvas");
  texture.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  texture.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  texture
    .getContext("2d")
    .drawImage(image, 0, 0, texture.width, texture.height);
  return { image: texture, spans, w, h, x0, y0, x1, y1 };
}
function oriented(mesh, axes) {
  const p = mesh.position,
    out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const axis = axes[j];
      out[i + j] = Math.sign(axis) * p[i + Math.abs(axis) - 1];
    }
  return { ...mesh, position: out };
}
function world(p, axes) {
  const out = [0, 0, 0];
  axes.forEach((axis, j) => (out[Math.abs(axis) - 1] = Math.sign(axis) * p[j]));
  return out;
}
export function insigniaMeshes(
  record,
  art,
  mesh,
  variant,
  marks,
  rows = 1,
  shoulderX = null,
  sleeveCenterY = null
) {
  const [left, right] = marks,
    female = variant[0] === "F",
    coat = variant[1] === "A",
    kind = record.kind;
  if (!coat && kind !== "RDI") return [];
  const aspect = (art.x1 - art.x0) / (art.y1 - art.y0);
  const height =
    record.heightMm ||
    (record.widthMm ? record.widthMm / aspect : kind === "SSI" ? 68 : 26);
  const width = record.widthMm || height * aspect;
  const frames = [];
  function surface(axes, x, y) {
    const m = oriented(mesh, axes),
      f = tangentMount(m, x, y, width, height);
    if (f) frames.push({ f, m, axes });
  }
  if (kind === "SSI") {
    surface([-3, 2, 1], 27, sleeveCenterY ?? ((female ? 1388 : 1425) - 12.7 - height / 2));
  }
  if (kind === "DUI") {
    for (const side of [-1, 1])
      surface(
        [side * 3, -side, 2],
        side * -25,
        -(shoulderX ?? (female ? 149 : 163))
      );
  }
  let crestCenter, crestBottom;
  if (kind === "RDI") {
    let x = marks.length >= 5 ? (marks[3][0] + marks[4][0]) / 2 : right[0],
      y = right[1] + (coat ? 3.175 : 6.35) + height / 2;
    if (variant === "FB") {
      x = marks[2][0] - 76.2;
      y = left[1] - 50.8 - Math.max(1, rows) * 9.525 + height / 2;
    }
    crestCenter=x;
    crestBottom=y-height/2;
    surface([1, 2, 3], x, y);
  }
  return frames.map(({ f, m, axes }, frameIndex) => {
    const sprite = frameIndex === 1 && art.opposite ? art.opposite : art;
    // A sleeve curves around the arm. Sample its surface once on a small grid and interpolate each decal vertex.
    const grid =
      kind === "SSI"
        ? Array.from({ length: 9 }, (_, j) =>
            Array.from({ length: 9 }, (_, i) =>
              depthAt(
                m,
                f.center[0] + (i / 8 - 0.5) * width,
                f.center[1] + (j / 8 - 0.5) * height
              )
            )
          )
        : null;
    function sleeveDepth(u, v) {
      const a = Math.max(0, Math.min(7, Math.floor(u * 8))),
        b = Math.max(0, Math.min(7, Math.floor(v * 8))),
        i = u * 8 - a,
        j = v * 8 - b;
      const z = [
        grid[b][a],
        grid[b][a + 1],
        grid[b + 1][a],
        grid[b + 1][a + 1],
      ];
      if (z.includes(null)) return null;
      return (
        (1 - j) * (z[0] * (1 - i) + z[1] * i) + j * (z[2] * (1 - i) + z[3] * i)
      );
    }
    const pos = [],
      uv = [],
      index = [],
      normal = [];
    for (const [left, right, row] of sprite.spans)
      for (let x0 = left; x0 < right; ) {
        const x1 = grid ? Math.min(right, x0 + 5) : right,
          start = pos.length / 3;
        for (const [px, py] of [
          [x0, row + 1],
          [x1, row + 1],
          [x1, row],
          [x0, row],
        ]) {
          const dx = ((px - sprite.x0) / (sprite.x1 - sprite.x0) - 0.5) * width,
            dy = (0.5 - (py - sprite.y0) / (sprite.y1 - sprite.y0)) * height;
          const p = vec3.scaleAndAdd([], f.center, f.right, dx);
          vec3.scaleAndAdd(p, p, f.up, dy);
          vec3.scaleAndAdd(p, p, f.normal, 1);
          if (grid) {
            const u = dx / width + 0.5,
              v = dy / height + 0.5,
              z = sleeveDepth(u, v);
            if (z !== null) {
              p[0] = f.center[0] + dx;
              p[1] = f.center[1] + dy;
              p[2] = z + 1.8;
            }
          }
          pos.push(...world(p, axes));
          normal.push(...world(f.normal, axes));
          uv.push(px / sprite.w, py / sprite.h);
        }
        index.push(start, start + 1, start + 2, start, start + 2, start + 3);
        x0 = x1;
      }
    if (kind==="RDI" && pos.length) {
      // Translate within the garment tangent plane so the visible crest edge sets the gap.
      let xmin=Infinity,xmax=-Infinity,ymin=Infinity;
      for(let i=0;i<pos.length;i+=3){
        xmin=Math.min(xmin,pos[i]); xmax=Math.max(xmax,pos[i]); ymin=Math.min(ymin,pos[i+1]);
      }
      const dx=crestCenter-(xmin+xmax)/2,dy=crestBottom-ymin;
      const dz=-(f.normal[0]*dx+f.normal[1]*dy)/f.normal[2];
      for(let i=0;i<pos.length;i+=3){pos[i]+=dx;pos[i+1]+=dy;pos[i+2]+=dz;}
    }
    return {
      sprite,
      frameIndex,
      axes,
      position: new Float32Array(pos),
      normal: new Float32Array(normal),
      uv: new Float32Array(uv),
      index: new Uint32Array(index),
    };
  });
}
// Corps affiliations with a corresponding packaged regimental design.
// Numbered regiment and unit affiliations require assignment information.
const corpsCrests = {
  Signal:"tioh-15360", "Adjutant General":"tioh-15266", Ordnance:"tioh-15356",
  Engineer:"tioh-15293", "Military Police":"tioh-15354", Quartermaster:"tioh-15359",
  "Military Intelligence":"tioh-15352", Transportation:"tioh-15363", Chemical:"tioh-15290",
  "Civil Affairs":"tioh-15291", "Judge Advocate":"tioh-15349", "Psychological Operations":"tioh-15357",
  Finance:"tioh-15343", "Acquisition Corps":"tioh-15265",
  Medical:"amedd-rdi", Dental:"amedd-rdi", "Medical Service":"amedd-rdi",
  "Medical Specialist":"amedd-rdi", Nurse:"amedd-rdi", Veterinarian:"amedd-rdi",
};
export function profileCrest(branch) {
  return Object.hasOwn(corpsCrests,branch) ? corpsCrests[branch] : null;
}
export async function insigniaPicker(onChange, initial = [], profile = {}) {
  const response = await fetch("./heraldry/catalog.json");
  if (!response.ok) throw Error("Catalog unavailable");
  const { records } = await response.json(),
    details = document.querySelector("#heraldry"),
    select = document.querySelector("#heraldType"),
    query = document.querySelector("#unitSearch"),
    list = document.querySelector("#unitResults"),
    status = document.querySelector("#heraldStatus");
  const dir = document.querySelector("#unitDirectory"),
    links = document.querySelector("#directoryLinks"),
    count = document.querySelector("#directoryCount");
  let units = null,
    crosslinks = {},
    chosenIds = null;
  async function directory() {
    if (!dir.open) return;
    if (!units) {
      try {
        const [directory, referenceMap] = await Promise.all(
          ["units", "unit-references"].map(async (f) =>
            (await fetch("./heraldry/" + f + ".json")).json()
          )
        );
        units = directory.units;
        crosslinks = referenceMap;
      } catch {
        count.textContent = "Directory unavailable";
        return;
      }
    }
    const words = unitTokens(query.value).trim().split(" "),
      found = units.filter((u) =>
        words.every((w) =>
          unitTokens(u.name + " " + u.groups.join(" ")).includes(w)
        )
      );
    count.textContent = found.length + " Army directory entries";
    links.replaceChildren(
      ...found.slice(0, 20).map((u) => {
        const li = document.createElement("li"),
          a = document.createElement("a");
        const refs = crosslinks[u.categoryId],
          ids = [
            ...(refs?.catalogItemIds ?? []),
            ...(refs?.nameMatchReferenceIds ?? []),
            ...(refs?.citedSourceReferenceIds ?? []),
          ];
        if (ids.length) {
          const chooseUnit = document.createElement("button");
          chooseUnit.textContent = u.name;
          chooseUnit.type = "button";
          if(u.symbol){
            const icon=new Image();icon.alt="";icon.width=28;icon.height=28;icon.src=u.symbol;
            icon.style.objectFit="contain";chooseUnit.prepend(icon);
          }
          chooseUnit.onclick = () => {
            query.value = u.name;
            chosenIds = new Set(ids);
            display();
            dir.open = false;
            list.focus();
          };
          li.append(chooseUnit);
        }
        a.textContent = ids.length ? "Army record" : u.name;
        a.href = u.sourceUrl;
        a.target = "_blank";
        a.rel = "noopener";
        li.append(a);
        return li;
      })
    );
  }
  dir.ontoggle = directory;
  const picked = new Map(),
    cache = new Map();
  const byId = new Map(records.map((r) => [r.id, r]));
  const localBySource = new Map();
  for (const r of records)
    if (r.referenceArtwork?.images?.length)
      localBySource.set(
        r.referenceArtwork.sourceRecordId,
        r.referenceArtwork.images
      );
  const offline = (r) =>
    r.localImage ||
    (r.referenceArtwork?.images ?? localBySource.get(r.id))?.[0]
      ?.localReferenceImage;
  const unavailable = new Map();
  const requests = new Map();
  let affiliationMode = profile.mode;
  let restoring = true;
  let citations,
    referenceLinks;
  async function loadArt(url, signal) {
    if (cache.has(url)) return cache.get(url);
    if ((unavailable.get(url) ?? 0) > Date.now())
      throw Error("Source temporarily unavailable");
    let art;
    if (new URL(url, document.baseURI).origin === location.origin)
      art = await artwork(url);
    else {
      const response = await fetch(url, {
        signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw Error("Source unavailable");
      const blob = await response.blob(),
        objectUrl = URL.createObjectURL(blob);
      try {
        art = await artwork(objectUrl);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }
    if (cache.size >= 16) cache.delete(cache.keys().next().value);
    cache.set(url, art);
    return art;
  }
  function publish() {
    if (!restoring) onChange([...picked.values()],affiliationMode);
    display();
  }
  async function choose(rec, slot = select.value, mode) {
    requests.get(slot)?.abort();
    const request = new AbortController();
    requests.set(slot,request);
    const latest = () => requests.get(slot) === request;
    if (!rec) {
      picked.delete(slot);
      requests.delete(slot);
      if (mode) affiliationMode=mode;
      publish();
      return;
    }
    try {
      status.textContent = "Loading artwork";
      const references =
        rec.referenceArtwork?.images ?? localBySource.get(rec.id) ?? [];
      let art,
        usedAlternate = false,
        revisionUnverified = false;
      if (offline(rec)) {
        art = await loadArt(offline(rec), request.signal);
        const opposite =
          rec.oppositeImage || references[1]?.localReferenceImage;
        if (opposite && !art.opposite)
          art.opposite = await loadArt(opposite, request.signal).catch(
            () => null
          );
      } else {
        citations ??= fetch("./heraldry/attributed-art.json")
          .then((r) => r.json())
          .catch(() => ({}));
        const alternates = ((await citations)[rec.id] ?? [])
          .map((id) => byId.get(id))
          .filter((r) => r?.kind === rec.kind);
        let matched;
        if (rec.categoryId && rec.status === "official-catalog") {
          referenceLinks ??= fetch("./heraldry/unit-references.json")
            .then((r) => r.json())
            .catch(() => ({}));
          const refs = (
            (await referenceLinks)[rec.categoryId]?.nameMatchReferenceIds ?? []
          )
            .map((id) => byId.get(id))
            .filter(
              (r) =>
                r?.kind === rec.kind && r.imageUrl && r.id.startsWith("usamm-")
            );
          if (refs.length === 1) {
            matched = refs[0];
            alternates.push(matched);
          }
        }
        const urls = [
          ...new Set(
            [
              ...alternates.map((r) => offline(r) || r.imageUrl),
              rec.imageUrl,
            ].filter(Boolean)
          ),
        ].slice(0, 3);
        if (!urls.length) throw Error("No source image");
        const timer = setTimeout(() => request.abort(), 3500);
        try {
          const result = await Promise.any(
            urls.map(async (url) => {
              try {
                return { art: await loadArt(url, request.signal), url };
              } catch (err) {
                if (latest()) unavailable.set(url, Date.now() + 60000);
                throw err;
              }
            })
          );
          art = result.art;
          usedAlternate = result.url !== rec.imageUrl;
          revisionUnverified =
            matched && result.url === (offline(matched) || matched.imageUrl);
        } finally {
          clearTimeout(timer);
          request.abort();
        }
      }
      if (!latest()) return;
      picked.set(slot, {
        record: rec,
        slot,
        art,
        usedAlternate,
        revisionUnverified,
      });
      if (mode) affiliationMode=mode;
      publish();
    } catch {
      if (latest()) {
        status.textContent = rec.name + ", Source image unavailable";
        const src = document.querySelector("#unitSource");
        src.hidden = false;
        src.href = rec.sourceUrl;
        src.textContent = "Open record source";
        list.value = picked.get(select.value)?.record.id ?? "";
      }
    } finally {
      if (latest()) requests.delete(slot);
    }
  }
  const tokens = new Map(records.map((r) => [r.id, unitTokens(r.name)]));
  const priority = (r) =>
    offline(r)
      ? 0
      : r.status === "official-catalog"
      ? 1
      : r.status === "archived-reference"
      ? 3
      : 2;
  function display() {
    const q = query.value.toLowerCase().trim(),
      kind = select.value,
      current = picked.get(kind)?.record;
    const words = unitTokens(q).trim().split(" ");
    const matches = records.filter(
      (r) =>
        (r.kind === (kind==="deployment"?"SSI":kind) || (kind === "RDI" && r.kind === "DUI")) &&
        (chosenIds
          ? chosenIds.has(r.id)
          : words.every((w) => tokens.get(r.id).includes(w)))
    );
    list.replaceChildren(new Option("None", ""));
    if (kind==="RDI" && profile.getBranch) {
      const automatic = byId.get(profileCrest(profile.getBranch()));
      list.prepend(new Option(automatic ? "Use profile: "+automatic.name : "Use service profile","@profile"));
    }
    matches.sort(
      (a, b) =>
        priority(a) - priority(b) ||
        Number(a.kind !== kind) - Number(b.kind !== kind)
    );
    const subset = matches.slice(0, 80);
    if (current && !subset.includes(current)) subset.unshift(current);
    const groups = new Map();
    for (const r of subset) {
      const groupName = [
        "On this device",
        "Institute of Heraldry",
        "Artwork references",
        "Archived designs",
      ][priority(r)];
      if (!groups.has(groupName)) {
        const grp = document.createElement("optgroup");
        grp.label = groupName;
        groups.set(groupName, grp);
        list.append(grp);
      }
      groups
        .get(groupName)
        .append(
          new Option(
            r.name +
              (kind === "RDI" && r.kind === "DUI" ? " (affiliation DUI)" : ""),
            r.id
          )
        );
    }
    list.value = kind==="RDI" && affiliationMode==="profile" ? "@profile" : current?.id ?? "";
    status.textContent =
      matches.length +
      " records" +
      (matches.length > 80 ? ", refine to narrow the list" : "");
    directory();
    const size = document.querySelector("#sizeNote");
    size.hidden = !current;
    if (current)
      size.textContent =
        (current.heightMm
          ? "Device height " + inchLabel(current.heightMm)
          : current.widthMm
          ? "Device width " + inchLabel(current.widthMm)
          : "Illustrative device size") +
        ", " +
        (picked.get(kind)?.revisionUnverified
          ? "Reference match, design revision unverified"
          : picked.get(kind)?.usedAlternate
          ? "Attributed reference artwork"
          : current.status === "design-identified"
          ? "Identified design"
          : current.status === "official-catalog"
          ? current.referenceArtwork && !current.localImage
            ? "Reference match, design revision unverified"
            : "Army catalog entry"
          : current.status === "archived-reference"
          ? "Archived design"
          : "Reference artwork");
    const src = document.querySelector("#unitSource");
    src.hidden = !current;
    if (current) {
      src.href = current.sourceUrl;
      src.textContent =
        current.status === "design-identified"
          ? "Design source"
          : "Reference source";
    }
  }
  select.onchange = display;
  query.oninput = () => {
    chosenIds = null;
    display();
  };
  async function applyProfile(force=false) {
    if (!profile.getBranch || (!force && affiliationMode!=="profile")) return;
    const rec=byId.get(profileCrest(profile.getBranch()));
    if (!force && rec && picked.get("RDI")?.record.id===rec.id && !requests.get("RDI")) return;
    // Remove a former branch's automatic crest while its replacement loads.
    if (affiliationMode==="profile" && picked.get("RDI")?.record.id!==rec?.id) {
      picked.delete("RDI");
      publish();
    }
    await choose(rec,"RDI","profile");
  }
  list.onchange = () => {
    if (select.value==="RDI" && list.value==="@profile") return applyProfile(true);
    if (select.value !== "RDI") profile.overrideUnitSlot?.(select.value);
    return choose(byId.get(list.value),select.value,select.value==="RDI"?"manual":undefined);
  };
  for (const entry of initial) {
    const rec = byId.get(entry?.id ?? entry);
    if (!rec) continue;
    const slot=entry?.slot==="deployment" && rec.kind==="SSI"?"deployment":entry?.slot==="RDI"?"RDI":rec.kind;
    if (profile.unitSlots?.includes(slot)) continue;
    if (slot==="RDI" && affiliationMode==="profile") continue;
    if (slot==="RDI" && !affiliationMode) affiliationMode="manual";
    await choose(rec,slot);
  }
  affiliationMode ??= "profile";
  const assigned = assignedInsignia(records, profile.unitId);
  await Promise.all([
    applyProfile(),
    ...(profile.unitSlots || []).map(slot => choose(assigned[slot], slot)),
  ]);
  restoring=false;
  publish();
  details.hidden = false;
  return {applyProfile};
}
