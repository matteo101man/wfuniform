import { MeshoptDecoder } from "meshoptimizer/decoder";
import { vec3 } from "gl-matrix";

// The Studio exports in this catalog each contain one textured, indexed bind-pose mesh.
export async function readStudio(bytes) {
  const header = new DataView(bytes);
  const len = header.getUint32(12, true);
  const gltf = JSON.parse(
    new TextDecoder().decode(new Uint8Array(bytes, 20, len))
  );
  const bin = new Uint8Array(bytes, 28 + len);
  await MeshoptDecoder.ready;
  const views = gltf.bufferViews.map((v) => {
    const e = v.extensions?.EXT_meshopt_compression;
    if (!e)
      return bin.subarray(
        v.byteOffset ?? 0,
        (v.byteOffset ?? 0) + v.byteLength
      );
    const result = new Uint8Array(e.count * e.byteStride);
    MeshoptDecoder.decodeGltfBuffer(
      result,
      e.count,
      e.byteStride,
      bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength),
      e.mode,
      e.filter
    );
    return result;
  });
  function attrib(index) {
    const a = gltf.accessors[index],
      v = gltf.bufferViews[a.bufferView],
      src = views[a.bufferView];
    const size = { VEC3: 3, VEC2: 2, VEC4: 4, SCALAR: 1 }[a.type];
    const [method, width, max] = {
      5126: ["getFloat32", 4, 1],
      5120: ["getInt8", 1, 127],
      5121: ["getUint8", 1, 255],
      5123: ["getUint16", 2, 65535],
      5125: ["getUint32", 4, 4294967295],
    }[a.componentType];
    const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
    const result =
      a.type === "SCALAR"
        ? new Uint32Array(a.count)
        : new Float32Array(a.count * size);
    for (let i = 0; i < a.count; i++)
      for (let j = 0; j < size; j++)
        result[i * size + j] =
          dv[method](
            (a.byteOffset ?? 0) +
              i * (v.byteStride ?? size * width) +
              j * width,
            true
          ) / (a.normalized ? max : 1);
    return result;
  }
  const p = gltf.meshes[0].primitives[0],
    a = p.attributes,
    img = gltf.images[0];
  const headWeights = new Float32Array(gltf.accessors[a.POSITION].count);
  const armWeights = new Float32Array(headWeights.length);
  if (gltf.skins?.length) {
    const joints = attrib(a.JOINTS_0),
      weights = attrib(a.WEIGHTS_0),
      names = gltf.skins[0].joints.map((j) => gltf.nodes[j].name);
    for (let i = 0; i < headWeights.length; i++)
      for (let j = 0; j < 4; j++) {
        const name = names[joints[i*4+j]], w = weights[i*4+j];
        if (/Head/.test(name)) headWeights[i] += w;
        if (/(?:Left|Right)(?:Arm|ForeArm|Hand)/.test(name)) armWeights[i] += w;
      }
  }
  return {
    position: attrib(a.POSITION),
    normal: attrib(a.NORMAL),
    uv: attrib(a.TEXCOORD_0),
    index: attrib(p.indices),
    image: new Blob([views[img.bufferView]], { type: img.mimeType }),
    headWeights, armWeights,
    skinned: !!gltf.skins?.length,
  };
}
export function fitMesh(mesh, [yaw, size, center]) {
  const p = mesh.position.slice(),
    n = mesh.normal.slice(),
    lo = [Infinity, Infinity, Infinity],
    hi = lo.map((x) => -x);
  const c = Math.cos((yaw * Math.PI) / 180),
    s = Math.sin((yaw * Math.PI) / 180);
  for (let i = 0; i < p.length; i += 3) {
    for (const a of [p, n]) {
      const x = a[i],
        z = a[i + 2];
      a[i] = x * c + z * s;
      a[i + 2] = z * c - x * s;
    }
    for (let j = 0; j < 3; j++) {
      lo[j] = Math.min(lo[j], p[i + j]);
      hi[j] = Math.max(hi[j], p[i + j]);
    }
  }
  const scale = size.map((x, j) => x / (hi[j] - lo[j]));
  for (let i = 0; i < p.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      p[i + j] = (p[i + j] - (lo[j] + hi[j]) / 2) * scale[j] + center[j];
      n[i + j] /= scale[j];
    }
    const v = n.subarray(i, i + 3);
    vec3.normalize(v, v);
  }
  return { ...mesh, position: p, normal: n };
}
// Nearest front surface under an (x,y) landmark. Interpolate depth on the actual triangle.
export function depthAt(mesh, x, y) {
  let z = -Infinity;
  const p = mesh.position,
    idx = mesh.index;
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k] * 3,
      b = idx[k + 1] * 3,
      c = idx[k + 2] * 3;
    if (
      x < Math.min(p[a], p[b], p[c]) ||
      x > Math.max(p[a], p[b], p[c]) ||
      y < Math.min(p[a + 1], p[b + 1], p[c + 1]) ||
      y > Math.max(p[a + 1], p[b + 1], p[c + 1])
    )
      continue;
    const dx = p[b] - p[a],
      dy = p[b + 1] - p[a + 1],
      ex = p[c] - p[a],
      ey = p[c + 1] - p[a + 1],
      det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-8) continue;
    const u = ((x - p[a]) * ey - (y - p[a + 1]) * ex) / det,
      v = (dx * (y - p[a + 1]) - dy * (x - p[a])) / det;
    if (u >= 0 && v >= 0 && u + v <= 1)
      z = Math.max(
        z,
        p[a + 2] + u * (p[b + 2] - p[a + 2]) + v * (p[c + 2] - p[a + 2])
      );
  }
  return Number.isFinite(z) ? z : null;
}
export function tangentMount(mesh, x, y, width, height) {
  const z = depthAt(mesh, x, y);
  if (z === null) return null;
  const slope = (dx, dy) =>
    ((depthAt(mesh, x + dx, y + dy) ?? z) -
      (depthAt(mesh, x - dx, y - dy) ?? z)) /
    (2 * (dx + dy));
  const sx = slope(width * 0.4, 0),
    sy = slope(0, Math.max(3, height * 0.4));
  const normal = vec3.normalize([], [-sx, -sy, 1]),
    right = vec3.normalize([], [1, 0, sx]),
    up = vec3.cross([], normal, right);
  let shift = 0;
  for (const a of [-0.5, -0.25, 0, 0.25, 0.5])
    for (const b of [-0.5, 0, 0.5]) {
      const dx = a * width * right[0] + b * height * up[0],
        dy = b * height * up[1];
      const surface = depthAt(mesh, x + dx, y + dy);
      if (surface !== null)
        shift = Math.max(
          shift,
          surface - (z + a * width * right[2] + b * height * up[2])
        );
    }
  return { center: [x, y, z + shift + 0.35], right, up, normal };
}
