const { webkit, devices } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await webkit.launch();
  try {
    const p = await b.newPage({ ...devices["iPhone 13"] });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:4178");
    await p.waitForFunction(
      () =>
        window.wfBench ||
        document.querySelector("#loading").textContent !== "Loading models",
      null,
      { timeout: 45000 }
    );
    if (!(await p.evaluate(() => !!window.wfBench)))
      throw Error(await p.locator("#loading").innerText());
    await p.selectOption("#variant", "FB");
    await p.waitForFunction(() => document.querySelector("#loading").hidden);
    await p.locator("#modelLayers summary").click();
    await p.selectOption("#plateLift", "50.8");
    const result = await p.evaluate(() => ({
      webgl: wfBench.gl.getParameter(wfBench.gl.VERSION),
      width: wfBench.stage.engine.W,
      height: wfBench.stage.engine.H,
      texture: wfBench.parts().Coat.bitmap.width,
      errors: wfBench.gl.getError(),
      scrollWidth: document.documentElement.scrollWidth,
      screenWidth: innerWidth,
    }));
    assert.deepEqual(errors, []);
    assert.equal(result.errors, 0);
    assert.equal(result.scrollWidth, result.screenWidth);
    console.log(result);
    await p.screenshot({ path: "comparison/webkit-mobile.png" });
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
