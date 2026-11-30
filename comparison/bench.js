import * as T from "three";
// Dev-only comparator. The production entry never imports Three.js.
export function baseline(stage) {
  const canvas = document.createElement("canvas"),
    r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true }),
    s = new T.Scene(),
    cam = new T.PerspectiveCamera();
  r.setSize(stage.engine.W, stage.engine.H, false);
  s.background = new T.Color("#e6e6dd");
  s.add(new T.HemisphereLight(0xffffff, 0xa4a49a, 2.1));
  const light = new T.DirectionalLight(0xfff3d8, 2.3);
  light.position.set(-600, 2000, 900);
  s.add(light);
  const maps = new Map();
  for (const d of stage.draws) {
    const g = new T.BufferGeometry(),
      src = d.geo.source;
    for (const [k, n] of [
      ["position", 3],
      ["normal", 3],
      ["uv", 2],
    ])
      if (src[k]) g.setAttribute(k, new T.BufferAttribute(src[k], n));
    if (src.index) g.setIndex(new T.BufferAttribute(src.index, 1));
    const mat =
      d.mode === "lines"
        ? new T.LineBasicMaterial()
        : new T.MeshStandardMaterial({
            roughness: d.mat.rough ?? 0.85,
            side: T.DoubleSide,
          });
    mat.color.fromArray(d.mat.color);
    if (d.mat.map) {
      if (!maps.has(d.mat.map)) {
        const t = new T.Texture(d.mat.map.source);
        t.flipY = false;
        t.colorSpace = T.SRGBColorSpace;
        t.needsUpdate = true;
        maps.set(d.mat.map, t);
      }
      mat.map = maps.get(d.mat.map);
    }
    const obj =
      d.mode === "lines" ? new T.LineSegments(g, mat) : new T.Mesh(g, mat);
    if (d.model) {
      obj.matrix.fromArray(d.model);
      obj.matrixAutoUpdate = false;
    }
    s.add(obj);
  }
  s.add(new T.GridHelper(4800, 48, 0xaeb7ab, 0xc4c9bf));
  return {
    canvas,
    gl: r.getContext(),
    draw() {
      stage.view();
      cam.projectionMatrix.fromArray(stage.proj);
      cam.matrixWorldInverse.fromArray(stage.viewMatrix);
      cam.matrixWorld.copy(cam.matrixWorldInverse).invert();
      cam.matrixAutoUpdate = false;
      cam.matrixWorldAutoUpdate = false;
      r.render(s, cam);
    },
  };
}
