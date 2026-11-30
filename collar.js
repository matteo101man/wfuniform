// Preserve the original head above a neck cross-section. Join the exact cut edges to an
// inset collar ring so the visible neck is continuous from every camera angle.
export function fittedNeck(body, variant) {
  const female = variant[0] === "F",
    cut = female ? 1477 : 1518,
    drop = female ? 7 : 10,
    retract = female ? 2 : variant === "MB" ? -6 : 9;
  const base = female ? 1388 : 1424,
    centerZ = female ? -38 : variant === "MB" ? 4 : -17;
  const p = Array.from(body.position),
    n = Array.from(body.normal),
    uv = Array.from(body.uv),
    weights = Array.from(body.headWeights);
  const index = [],
    original = body.position.length / 3,
    verts = new Map();
  const read = (i) => ({
    p: Array.from(body.position.slice(i * 3, i * 3 + 3)),
    n: Array.from(body.normal.slice(i * 3, i * 3 + 3)),
    uv: Array.from(body.uv.slice(i * 2, i * 2 + 2)),
    w: body.headWeights[i],
  });
  const interp = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
  function store(v) {
    const id = p.length / 3;
    p.push(...v.p);
    n.push(...v.n);
    uv.push(...v.uv);
    weights.push(v.w);
    return id;
  }
  function upper(v) {
    const [x, y, z] = v.p,
      blend = Math.max(0, 1 - (y - cut) / 32);
    // Taper only the bottom of the source neck; the face keeps its original proportions.
    const dx = x,
      dz = z - (female ? -36 : -20),
      r = Math.hypot(dx / (female ? 40 : 44), dz / (female ? 36 : 39)),
      k = r > 1 ? 1 + blend * (1 / r - 1) : 1;
    return {
      ...v,
      p: [
        dx * k,
        y - drop,
        centerZ +
          dz * k +
          (1 - blend) * ((female ? -36 : -20) - centerZ - retract),
      ],
    };
  }
  function sourceVertex(i) {
    if (!verts.has(i)) verts.set(i, store(upper(read(i))));
    return verts.get(i);
  }
  function cutVertex(a, b) {
    const va = read(a),
      vb = read(b),
      t = (cut - va.p[1]) / (vb.p[1] - va.p[1]);
    return upper({
      p: interp(va.p, vb.p, t),
      n: interp(va.n, vb.n, t),
      uv: interp(va.uv, vb.uv, t),
      w: va.w + t * (vb.w - va.w),
    });
  }
  for (let i = 0; i < body.index.length; i += 3) {
    const tri = Array.from(body.index.slice(i, i + 3)),
      ys = tri.map((k) => body.position[k * 3 + 1]);
    if (Math.max(...ys) < cut) {
      if (Math.max(...ys) < base - 5) index.push(...tri);
      continue;
    }
    if (Math.min(...ys) >= cut) {
      index.push(...tri.map(sourceVertex));
      continue;
    }
    const poly = [],
      edges = [];
    for (let j = 0; j < 3; j++) {
      const a = tri[j],
        b = tri[(j + 1) % 3],
        inside = ys[j] >= cut;
      if (inside) poly.push(sourceVertex(a));
      if (inside !== ys[(j + 1) % 3] >= cut) {
        const v = cutVertex(a, b),
          id = store(v);
        edges.push({ v, id });
        poly.push(id);
      }
    }
    for (let j = 1; j < poly.length - 1; j++)
      index.push(poly[0], poly[j], poly[j + 1]);
    if (edges.length !== 2) continue;
    let prev = edges.map((e) => e.id);
    for (const t of [0.35, 0.7, 1]) {
      const ids = edges.map(({ v }) => {
        const x = v.p[0] * (1 - 0.12 * t),
          z = centerZ + (v.p[2] - centerZ) * (1 - 0.15 * t);
        return store({
          ...v,
          p: [x, v.p[1] + (base - v.p[1]) * t, z],
          w: v.w * (1 - t),
        });
      });
      index.push(prev[0], prev[1], ids[1], prev[0], ids[1], ids[0]);
      prev = ids;
    }
  }
  return {
    ...body,
    position: Float32Array.from(p),
    normal: Float32Array.from(n),
    uv: Float32Array.from(uv),
    headWeights: Float32Array.from(weights),
    index: Uint32Array.from(index),
    collarStart: original,
  };
}
