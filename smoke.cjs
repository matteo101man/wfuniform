const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
        viewport: { width: 1280, height: 820 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:4178");
    await page.locator("#skipProfile").click();
    await page.waitForFunction(
      () =>
        document.querySelector("#loading").hidden &&
        !document.querySelector("#headTurn").disabled
    );
    await page.locator("#modelLayers summary").click();
    await page.getByLabel("Headgear").selectOption("Uncovered");
    const headRegion = await page.evaluate(() => {
      const b = document.querySelector("#stage canvas").getBoundingClientRect(),
        p = wfBench.stage.project([0, 1650, 70]);
      return {
        x: Math.round(b.left + ((1 + p[0]) * b.width) / 2) - 12,
        y: Math.round(b.top + ((1 - p[1]) * b.height) / 2) - 12,
        width: 24,
        height: 24,
      };
    });
    await page.waitForTimeout(250);
    const neutralHead = await page.screenshot({ clip: headRegion });
    await page.locator("#headTurn").fill("15");
    await page.waitForTimeout(250);
    const turnedHead = await page.screenshot({ clip: headRegion });
    assert.ok(
      !neutralHead.equals(turnedHead),
      "Head pose changes the rendered face"
    );
    assert.equal(await page.locator("#turnValue").textContent(), "15°");
    await page.locator("#headTurn").fill("0");
    await page.getByLabel("Headgear").selectOption("Garrison cap");
    await page.getByLabel("Shoes", { exact: true }).uncheck();
    await page.getByLabel("Shoes", { exact: true }).check();
    await page.locator("#modelLayers summary").click();
    await page.getByRole("button", { name: "Rack", exact: true }).click();
    await page.screenshot({ path: "rack-view.png" });
    await page.getByLabel("Nameplate", { exact: true }).fill("SMITH");
    await page.getByLabel("Headgear").selectOption("Service cap");
    await page.getByLabel("Army Good Conduct", { exact: true }).uncheck();
    await page.getByLabel("Show measurement").uncheck();
    assert.equal(await page.locator("#label").isVisible(), false);
    await page.reload();
    await page.waitForSelector("canvas");
    assert.equal(await page.locator("#surname").inputValue(), "SMITH");
    assert.equal(await page.locator("#cap").inputValue(), "Service cap");
    assert.equal(await page.getByLabel("Army Good Conduct", { exact: true }).isChecked(), false);
    await page.getByRole("button", { name: "Pan", exact: true }).click();
    assert.equal(
      await page.locator("#pan").getAttribute("aria-pressed"),
      "true"
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Full view", exact: true }).click();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      ),
      true
    );
    assert.deepEqual(errors, []);
    console.log(
      "Camera, selections, measurement visibility, persistence, mobile width passed."
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
