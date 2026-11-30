const { chromium } = require("playwright"),
  fs = require("fs");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await b.newPage({
      viewport: { width: 1000, height: 740 },
      deviceScaleFactor: 1,
    });
    await p.goto("http://127.0.0.1:4178");
    await p.waitForFunction(() => window.wfBench);
    await p.waitForTimeout(800);
    const data = await p.evaluate(async () => {
      const { stage } = wfBench,
        base = (await import("/comparison/bench.js")).baseline(stage),
        ext = base.gl.getExtension("WEBGL_debug_renderer_info"),
        gpu = ext
          ? base.gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
          : "unknown";
      const results = {},
        samples = { baseline: [], skyshades: [] };
      let photos = {};
      for (const backend of [
        "baseline",
        "skyshades",
        "skyshades",
        "baseline",
        "baseline",
        "skyshades",
      ]) {
        const gl = backend === "baseline" ? base.gl : stage.engine.gl,
          draw = backend === "baseline" ? base.draw : () => stage.paint(),
          times = [];
        for (let i = -10; i < 50; i++) {
          const angle = 0.1 + Math.max(0, i) * 0.012;
          stage.target = [20, 1320, 0];
          stage.eye = [1200 * Math.sin(angle), 1380, 1200 * Math.cos(angle)];
          gl.finish();
          const t = performance.now();
          draw();
          gl.readPixels(
            0,
            0,
            1,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            new Uint8Array(4)
          );
          times.push(performance.now() - t);
        }
        stage.target = [36, 1340, 105];
        stage.eye = [157, 1374, 1215];
        for (let i = 0; i < 7; i++) draw();
        photos[backend] = (
          backend === "baseline" ? base.canvas : stage.canvas
        ).toDataURL();
        samples[backend].push(...times.slice(10));
        const a = samples[backend].sort((a, b) => a - b);
        const err = gl.getError();
        if (err) throw Error(backend + " GL error " + err);
        results[backend] = {
          p50Ms: a[Math.floor((a.length - 1) * 0.5)],
          p95Ms: a[Math.floor((a.length - 1) * 0.95)],
          frames: a.length,
        };
      }
      return {
        gpu,
        width: stage.engine.W,
        height: stage.engine.H,
        results,
        photos,
      };
    });
    for (const [n, uri] of Object.entries(data.photos))
      fs.writeFileSync(
        "comparison/" + n + ".png",
        Buffer.from(uri.split(",")[1], "base64")
      );
    delete data.photos;
    data.browser = b.version();
    fs.writeFileSync("comparison/timing.json", JSON.stringify(data, null, 2));
    console.log(data);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
