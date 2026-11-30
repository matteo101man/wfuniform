const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 820 },
      deviceScaleFactor: 1,
    });
    page.on("pageerror", (e) => console.error(e));
    await page.goto("http://127.0.0.1:4178");
    await page.waitForSelector("canvas");
    await page.waitForTimeout(750);
    await page.screenshot({ path: "preview.png" });
    const models = await page.evaluate(async () => {
      const { uniformParts } = await import("/model.js");
      const { GLTFExporter } = await import(
        "/node_modules/three/examples/jsm/exporters/GLTFExporter.js"
      );
      const result = {};
      for (const [name, part] of Object.entries(uniformParts())) {
        part.scale.setScalar(0.001);
        const bytes = await new GLTFExporter().parseAsync(part, {
          binary: true,
        });
        result[name] = Array.from(new Uint8Array(bytes));
      }
      return result;
    });
    fs.mkdirSync("models", { recursive: true });
    for (const [name, bytes] of Object.entries(models))
      fs.writeFileSync("models/" + name + ".glb", Buffer.from(bytes));
    console.log(Object.keys(models));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
