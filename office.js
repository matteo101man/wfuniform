import { mat4, vec3 } from "gl-matrix";

// Stationary office geometry in the garment world's millimetres.
export const ceilingBars = [-1600,1600].map(x => [x,3767,200]);
export async function office(stage) {
  async function loadFinish(name) {
    const image = new Image();
    image.src = new URL("./office/" + name + ".webp", document.baseURI).href;
    await image.decode();
    return stage.texture("office-" + name, image, 0, true);
  }
  const [paint,floor] = await Promise.all(["painted-plaster","contract-carpet"].map(loadFinish));
  const draws = [],
    geom = (p, n, idx, uv) =>
      stage.geometry({
        position: Float32Array.from(p),
        normal: Float32Array.from(n),
        index: Uint16Array.from(idx),
        uv: uv && Float32Array.from(uv),
      });
  const p = [],
    n = [],
    idx = [],
    cubeUV = [];
  for (const [a, b, c] of [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ])
    for (const s of [-1, 1]) {
      const k = p.length / 3;
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const pos = [0, 0, 0],
          norm = [0, 0, 0];
        pos[a] = s * 0.5;
        pos[b] = s * u * 0.5;
        pos[c] = v * 0.5;
        norm[a] = s;
        p.push(...pos);
        n.push(...norm);
        cubeUV.push((u + 1) / 2, (1 - v) / 2);
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  const cube = geom(p, n, idx, cubeUV);
  function surfaceMap(name, paint) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    paint(c.getContext("2d"));
    return stage.texture(name, c);
  }
  // Grayscale albedo detail keeps the room's existing warm paint and light colors.
  // World-space repeat sizes below are in millimetres.
  function finish(name, base, variation, pattern) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    const pixels = ctx.createImageData(256, 256);
    let seed = 7101;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (let i = 0; i < pixels.data.length; i += 4) {
      const value = base + (random() - 0.5) * variation;
      pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = value;
      pixels.data[i+3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    pattern(ctx, random);
    return stage.texture("office-" + name, canvas, 0, true);
  }
  const ceiling = finish("acoustic-tile", 237, 11, (ctx, random) => {
    ctx.fillStyle="#77756d";
    for(let i=0;i<1000;i++) ctx.fillRect(random()*256,random()*256,random()*1.7+0.3,0.7);
    ctx.fillStyle="#aaa99e";ctx.fillRect(0,0,4,256);ctx.fillRect(0,0,256,7);
    ctx.fillStyle="#e2e0d6";ctx.fillRect(1,0,2,256);ctx.fillRect(0,1,256,4);
  });
  const diffuser = finish("prismatic-lens", 232, 4, ctx => {
    for (let y=0;y<256;y+=8) for(let x=0;x<256;x+=8) {
      ctx.fillStyle="#fffdf2";ctx.beginPath();ctx.moveTo(x,y+4);
      ctx.lineTo(x+4,y);ctx.lineTo(x+8,y+4);ctx.fill();
      ctx.fillStyle="#919997";ctx.beginPath();ctx.moveTo(x,y+4);
      ctx.lineTo(x+4,y+8);ctx.lineTo(x+8,y+4);ctx.fill();
    }
  });
  const wood = surfaceMap("office-wood", (ctx) => {
    ctx.fillStyle = "#e8decc";
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 210; i++) {
      const y = i * 1.3;
      ctx.strokeStyle = i % 5 ? "#755e4917" : "#9e88683b";
      ctx.lineWidth = (i % 3) * 0.4 + 0.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        160,
        y + 4 * Math.sin(i),
        300,
        y + 5 * Math.cos(i * 0.7),
        512,
        y + 3 * Math.sin(i * 0.5)
      );
      ctx.stroke();
    }
  });
  let castShadow = false;
  function add(geo, center, size, color, props = {}) {
    const model = mat4.fromTranslation([], center);
    mat4.scale(model, model, size);
    draws.push({
      geo,
      model,
      doubleSided: true,
      castShadow,
      mat: { color, rough: 0.83, ...props },
    });
  }
  function box(center, size, color, mat) {
    add(cube, center, size, color, mat);
  }
  const tiledGeometry = new Map();
  function tiledBox(center, size, color, map, pitch, material={}) {
    const key = [...size,...pitch].join("/");
    if (!tiledGeometry.has(key)) {
      const uv = [];
      for(let i=0;i<p.length;i+=3) {
        const horizontal = n[i] ? 2 : 0;
        const vertical = n[i+1] ? 2 : 1;
        uv.push((p[i+horizontal]+0.5)*size[horizontal]/pitch[0],
                (p[i+vertical]+0.5)*size[vertical]/pitch[1]);
      }
      tiledGeometry.set(key,geom(p,n,idx,uv));
    }
    add(tiledGeometry.get(key),center,size,color,{map,...material});
  }
  function lathe(profile, center, color, props) {
    const p = [],
      n = [],
      idx = [],
      N = 48;
    for (let j = 1; j < profile.length; j++) {
      const [r0, y0] = profile[j - 1],
        [r1, y1] = profile[j];
      for (let i = 0; i <= N; i++) {
        const t = (i / N) * Math.PI * 2,
          s = Math.sin(t),
          c = Math.cos(t),
          norm = vec3.normalize([], [(y1 - y0) * s, r0 - r1, (y1 - y0) * c]),
          k = p.length / 3;
        p.push(r0 * s, y0, r0 * c, r1 * s, y1, r1 * c);
        n.push(...norm, ...norm);
        if (i) idx.push(k - 2, k, k + 1, k - 2, k + 1, k - 1);
      }
    }
    add(geom(p, n, idx), center, [1, 1, 1], color, props);
  }
  const plaster = [0.55, 0.55, 0.50],
    trim = [0.19, 0.225, 0.197],
    oak = [0.19, 0.112, 0.065],
    edge = [0.095, 0.061, 0.04];
  function panelledWall(x, z, span, side, inward) {
    const point = (along, y, depth) => side
      ? [x + depth * inward, y, z + along]
      : [x + along, y, z + depth * inward];
    const size = (width, height, depth) => side
      ? [depth, height, width] : [width, height, depth];

    tiledBox(point(0,1900,0),size(span,3800,60),plaster,paint,[2200,2200]);
    // End the side trim against the front and rear trim at the inside corners.
    const panelSpan = side ? span - 110 : span;
    const railSpan = side ? span - 152 : span;
    tiledBox(point(0,480,43),size(panelSpan,960,24),trim,paint,[500,500]);
    box(point(0,973,52),size(railSpan,22,48),[0.26,0.28,0.24]);
    for (let along=320; along<span/2-100; along+=640) {
      for (const offset of [-along,along])
        box(point(offset,490,61),size(18,950,15),[0.23,0.26,0.225]);
    }
  }
  panelledWall(0,-2200,11000,false,1);
  panelledWall(0,3850,11000,false,-1);
  panelledWall(-5300,825,6050,true,1);
  panelledWall(5300,825,6050,true,-1);
  tiledBox([0,3820,820],[11000,60,6100],[0.68,0.68,0.63],ceiling,[1200,600]);
  tiledBox([0,-26,0],[12000,48,12000],[0.62,0.61,0.58],floor,[1000,1000]);
  // The room shell receives indoor lighting. Furniture and fixtures also cast shadows.
  castShadow = true;
  for (const [x,y,z] of ceilingBars) {
    const frame = {metal:0.45,rough:0.48};
    box([x,y+16,z],[1162,26,496],[0.36,0.38,0.37],frame);
    tiledBox([x,y,z],[1136,7,467],[0.85,0.86,0.82],diffuser,[420,420],
      {rough:0.46, emissive:[0.66,0.68,0.62]});
    // Recessed cross blades interrupt the bright diffuser at normal viewing distances.
    for(let blade=-3;blade<=3;blade++)
      box([x+blade*145,y-6,z],[7,13,467],[0.47,0.49,0.47],frame);
    box([x,y-6,z],[1136,13,5],[0.47,0.49,0.47],frame);
  }
  box([315, 788, -1300], [1750, 45, 680], oak, { map: wood });
  box([315, 690, -1495], [1660, 160, 35], edge);
  for (const x of [-487, 1117])
    for (const z of [-1565, -1035]) box([x, 388, z], [52, 776, 52], edge);
  // Desk drawers and shallow metal pulls.
  box([903, 573, -1320], [380, 390, 530], oak);
  for (let j = 0; j < 3; j++) {
    box([903, 448 + 117 * j, -1048], [362, 111, 18], [0.158, 0.093, 0.056], {
      map: wood,
    });
    box([903, 468 + 117 * j, -1031], [99, 8, 14], [0.29, 0.27, 0.21], {
      metal: 0.55,
      rough: 0.46,
    });
  }
  const brass = [0.34, 0.235, 0.115],
    green = [0.085, 0.135, 0.105],
    lamp = [500, 812, -1285];
  lathe(
    [
      [0, 0],
      [94, 0],
      [94, 7],
      [89, 17],
      [57, 25],
      [15, 30],
      [9, 42],
      [9, 335],
      [22, 345],
    ],
    lamp,
    brass,
    { metal: 0.65, rough: 0.39 }
  );
  lathe(
    [
      [125, 300],
      [127, 305],
      [75, 410],
      [65, 417],
      [0, 417],
    ],
    lamp,
    green,
    { rough: 0.54 }
  );
  lathe(
    [
      [0, 301],
      [120, 301],
      [124, 305],
    ],
    lamp,
    [0.71, 0.52, 0.29],
    { emissive: [0.25, 0.16, 0.075] }
  );
  box([95, 821, -1320], [236, 16, 148], [0.118, 0.135, 0.12]);
  box([93, 836, -1322], [224, 13, 143], [0.32, 0.28, 0.2]);
  const flagX = -670,
    flagZ = -1190;
  lathe(
    [
      [0, 0],
      [116, 0],
      [112, 18],
      [65, 35],
      [22, 48],
      [30, 64],
      [32, 140],
      [24, 155],
      [13, 155],
      [12, 2110],
      [22, 2125],
      [3, 2190],
    ],
    [flagX, 0, flagZ],
    brass,
    { metal: 0.52, rough: 0.44 }
  );
  const tex = document.createElement("canvas");
  tex.width = 988;
  tex.height = 520;
  const ctx = tex.getContext("2d");
  for (let i = 0; i < 13; i++) {
    ctx.fillStyle = i % 2 ? "#e8e4d5" : "#813642";
    ctx.fillRect(0, i * 40, 988, 40);
  }
  ctx.fillStyle = "#29394f";
  ctx.fillRect(0, 0, 395, 280);
  ctx.fillStyle = "#e8e4d5";
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < (row % 2 ? 5 : 6); col++) {
      const x = ((col + 1 + (row % 2 ? 0.5 : 0)) * 395) / 7,
        y = (row + 1) * 28;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k * Math.PI) / 5 - Math.PI / 2,
          r = k % 2 ? 3.2 : 8;
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.fill();
    }
  const cloth = [],
    norm = [],
    uv = [],
    tri = [],
    cols = 64,
    rows = 34;
  function flag(u, v) {
    const a = u * 5.6 - 0.6 + v * 0.35,
      radius = 22 + u * (78 + 16 * Math.sin(v * Math.PI)) + 4 * Math.sin(3 * a);
    return [
      flagX + radius * Math.sin(a) + 60 * u * u,
      2070 - 830 * v - 335 * u ** 1.35,
      flagZ + radius * Math.cos(a),
    ];
  }
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const u = i / cols,
        v = j / rows,
        k = cloth.length / 3;
      cloth.push(...flag(u, v));
      uv.push(u, v);
      const du = vec3.sub([], flag(u + 0.001, v), flag(u, v)),
        dv = vec3.sub([], flag(u, v + 0.001), flag(u, v));
      norm.push(...vec3.normalize([], vec3.cross([], du, dv)));
      if (i && j)
        tri.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1);
    }
  add(geom(cloth, norm, tri, uv), [0, 0, 0], [1, 1, 1], [1, 1, 1], {
    map: stage.texture("office-flag", tex),
  });
  return draws;
}
