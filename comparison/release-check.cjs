const { webkit, devices } = require("playwright");
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
(async () => {
  const dir = path.resolve("ios/App/App/public"),
    mimes = {
      ".html": "text/html",
      ".js": "text/javascript",
      ".css": "text/css",
      ".json": "application/json",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".jpg": "image/jpeg",
    };
  const server = http.createServer((req, res) => {
    let pathname = decodeURIComponent(
        new URL(req.url, "http://localhost").pathname
      ),
      target = path.resolve(
        dir,
        "." + (pathname === "/" ? "/index.html" : pathname)
      );
    if (!target.startsWith(dir + path.sep) || !fs.existsSync(target)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader(
      "Content-Type",
      mimes[path.extname(target)] || "application/octet-stream"
    );
    fs.createReadStream(target).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const b = await webkit.launch();
  try {
    const p = await b.newPage({ ...devices["iPhone 13"] });
    let errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:" + server.address().port);
    await p.fill("#profileName", "Validation");
    await p.selectOption("#profileGrade", "o3");
    await p.selectOption("#profileBranch", "Infantry");
    await p.fill("#profileYear", "2024");
    await p.click("#profileForm button[type=submit]");
    await p.waitForFunction(
      () =>
        document.querySelector("#setupSurvey").hidden &&
        document.querySelector("#surname").value === "VALIDATION"
    );
    assert.equal(
      await p
        .locator("header img")
        .evaluateAll(images => images.length === 1 && images.every(i => i.complete && i.naturalWidth > 0)),
      true
    );
    assert.equal(await p.locator("title").textContent(), "WFUniform");
    await p.waitForFunction(() => document.querySelector("#loading").hidden);
    assert.equal(await p.evaluate(() => typeof window.wfBench), "undefined");
    for (const variant of ["FA", "FB", "MB", "MA"]) {
      await p.selectOption("#variant", variant);
      await p.waitForFunction(() => document.querySelector("#loading").hidden);
    }
    await p.getByText("Branch and grade", { exact: true }).click();
    await p.selectOption("#service-grade", "o6");
    await p.click("#inspectCap");
    await p.waitForFunction(() =>
      performance
        .getEntriesByType("resource")
        .some(
          (r) => r.name.endsWith("/cap-grades/o6.glb") && r.decodedBodySize > 0
        )
    );
    await p.locator("#heraldry > summary").click();
    await p.selectOption("#heraldType", "SSI");
    await p.selectOption("#unitResults", "1cd-ssi");
    await p.waitForFunction(() =>
      JSON.parse(localStorage.getItem("wfu-profile")).insignia.includes(
        "1cd-ssi"
      )
    );
    assert.deepEqual(errors, []);
    console.log(
      "Packaged iOS web assets passed Windows WebKit mobile smoke check with all four garments and offline SVG SSI."
    );
  } finally {
    await b.close();
    server.closeAllConnections();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
