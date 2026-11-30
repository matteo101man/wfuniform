const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 1100, height: 800 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:4178");
    await page.waitForFunction(() => window.wfBench);
    const checkParts = (cloth, cap) =>
      page.waitForFunction(
        ([a, b]) => {
          const draws = window.wfBench?.stage.draws ?? [];
          return (
            draws.filter((d) => d.part === "Coat").length === a &&
            draws.filter((d) => d.part === "Garrison cap").length === b
          );
        },
        [cloth, cap]
      );
    await checkParts(4, 0);
    await page.getByText("Branch and grade", { exact: true }).click();
    await page.selectOption("#service-grade", "o3");
    await checkParts(6, 1);
    await page.locator("#modelLayers > summary").click();
    await page.locator("#headTurn").evaluate((el) => {
      el.value = "18";
      el.dispatchEvent(new Event("input"));
    });
    assert(
      await page.evaluate(() => {
        const d = wfBench.stage.draws.find(
          (item) => item.part === "Garrison cap"
        );
        return (
          d.model &&
          wfBench.stage.draws.some(
            (item) => item !== d && item.model === d.model
          )
        );
      })
    );
    await page.selectOption("#variant", "FB");
    await page.waitForFunction(() => document.querySelector("#loading").hidden);
    await checkParts(2, 1);
    await page.selectOption("#cap", "Service cap");
    await checkParts(2, 0);
    await page.reload();
    await page.waitForFunction(() => window.wfBench);
    await checkParts(2, 0);
    assert.equal(await page.locator("#service-grade").inputValue(), "o3");
    assert.equal(await page.evaluate(() => wfBench.gl.getError()), 0);
    assert.deepEqual(errors, []);
    console.log(
      "Verified service-device surfaces, cap transform, grade persistence and garment switches."
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
