const cache = new Map();

// The generator writes one indexed glTF primitive per metal or enamel finish.
// All meshes are local to their pin back, with +Z facing away from the fabric.
export function decodeCapGrade(bytes) {
  const length = new DataView(bytes).getUint32(12, true);
  const doc = JSON.parse(
    new TextDecoder().decode(new Uint8Array(bytes, 20, length))
  );
  function attribute(id) {
    const a = doc.accessors[id],
      view = doc.bufferViews[a.bufferView],
      offset = 28 + length + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return a.type === "SCALAR"
      ? new Uint16Array(bytes, offset, a.count)
      : new Float32Array(bytes, offset, a.count * 3);
  }
  return doc.meshes[0].primitives.map((p) => ({
    positions: attribute(p.attributes.POSITION),
    normals: attribute(p.attributes.NORMAL),
    indices: attribute(p.indices),
    material: doc.materials[p.material].pbrMetallicRoughness,
  }));
}
export async function mountedCasting(
  asset,
  frame,
  { part, axes, key, angle = 0, mirror = false, width, height, starFrames }
) {
  if (!cache.has(asset))
    cache.set(
      asset,
      fetch("./" + asset + ".glb")
        .then(async (r) => {
          if (!r.ok) throw Error("Missing casting " + asset);
          return decodeCapGrade(await r.arrayBuffer());
        })
        .catch((e) => {
          cache.delete(asset);
          throw e;
        })
    );
  const groups = await cache.get(asset);
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  if (width || height)
    for (const { positions: p } of groups)
      for (let i = 0; i < p.length; i += 3) {
        minX = Math.min(minX, p[i]);
        maxX = Math.max(maxX, p[i]);
        minY = Math.min(minY, p[i + 1]);
        maxY = Math.max(maxY, p[i + 1]);
      }
  const scaleX = width
    ? width / ((maxX - minX) * 1000)
    : height
    ? height / ((maxY - minY) * 1000)
    : 1;
  const scaleY = height ? height / ((maxY - minY) * 1000) : scaleX;
  const grade = asset.split("/").pop(),
    cs = Math.cos(angle),
    sn = Math.sin(angle);
  if (typeof frame === "function") {
    const w = (maxX - minX) * 1000 * scaleX,
      h = (maxY - minY) * 1000 * scaleY;
    frame = frame(
      Math.abs(w * cs) + Math.abs(h * sn),
      Math.abs(w * sn) + Math.abs(h * cs)
    );
    if (!frame) return [];
  }
  const [a, b, c] = axes.map(Math.abs);
  const handedness = Math.sign(
    (b - a) * (c - a) * (c - b) * axes[0] * axes[1] * axes[2]
  );
  const reverse = handedness < 0 !== mirror;
  return groups.map(({ positions, normals, indices, material }) => {
    const position = new Float32Array(positions.length),
      normal = new Float32Array(normals.length);
    const stars = /^o(?:8|9|10)$/.test(grade) ? Number(grade.slice(1)) - 6 : 1;
    for (let i = 0; i < position.length; i += 3) {
      let basis = frame,
        x = positions[i] * 1000;
      if (stars > 1 && starFrames) {
        // Each star is a separate rigid casting. Keep its planar back tangent to the curtain.
        const member = Math.floor(i / (position.length / stars));
        basis = starFrames[member];
        x -= (member - (stars - 1) / 2) * 18.12;
      }
      const lx = x * scaleX * (mirror ? -1 : 1),
        ly = positions[i + 1] * 1000 * scaleY,
        z = positions[i + 2] * 1000;
      const tx = lx * cs - ly * sn,
        ty = lx * sn + ly * cs;
      const nx = (normals[i] * (mirror ? -1 : 1)) / scaleX,
        ny = normals[i + 1] / scaleY,
        nz = normals[i + 2];
      const mag = Math.hypot(nx, ny, nz) || 1;
      for (let axis = 0; axis < 3; axis++) {
        const world = Math.abs(axes[axis]) - 1,
          sign = Math.sign(axes[axis]);
        position[i + world] =
          sign *
          (basis.center[axis] +
            tx * basis.right[axis] +
            ty * basis.up[axis] +
            z * basis.normal[axis]);
        normal[i + world] =
          (sign *
            ((nx * cs - ny * sn) * basis.right[axis] +
              (nx * sn + ny * cs) * basis.up[axis] +
              nz * basis.normal[axis])) /
          mag;
      }
    }
    const index = reverse ? indices.slice() : indices;
    if (reverse)
      for (let k = 0; k < index.length; k += 3)
        [index[k], index[k + 1]] = [index[k + 1], index[k]];
    return {
      part,
      key,
      axes,
      mesh: { position, normal, index },
      material: {
        color: material.baseColorFactor.slice(0, 3),
        rough: material.roughnessFactor,
        metal: material.metallicFactor,
      },
    };
  });
}

export function capGrade(grade, frame, starFrames) {
  return mountedCasting("cap-grades/" + grade, frame, {
    part: "Garrison cap",
    axes: [-3, 2, 1],
    key: "cast-" + grade,
    starFrames,
  });
}
