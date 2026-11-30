const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 1024, height: 920 } }),
      remote = [],
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route(/^https:\/\//, (r) => {
      remote.push(r.request().url());
      return r.abort();
    });
    await p.goto("http://127.0.0.1:4178");
    await p.locator("#skipProfile").click();
    await p.waitForFunction(() => window.wfBench);
    await p.selectOption("#cap", "Service cap");
    await p.locator("#measure").check();
    await p
      .locator("#guideOptions")
      .evaluate((n) => (n.parentElement.open = true));
    for (const [grade, key] of [
      ["sgt", "enlisted"],
      ["o3", "officer"],
    ]) {
      await p.selectOption("#service-grade", grade, { force: true });
      const cb = p
        .locator("#guideOptions label")
        .filter({
          hasText: key === "officer" ? "Officer eagle" : "Enlisted disk",
        })
        .locator("input");
      await cb.check();
      await p.locator("#inspectCap").click();
      await p.waitForFunction(() =>
        [...document.querySelectorAll(".piece-label")].some((n) => !n.hidden)
      );
      await p.waitForTimeout(400);
      await p
        .locator("canvas")
        .screenshot({ path: "comparison/service-cap-" + key + ".png" });
      const pose = await p.evaluate(() => {
        const located = () =>
          wfBench.stage.draws.find((d) => d.entry?.part === "Service cap");
        const before = Array.from(located().model),
          control = document.querySelector("#headTurn");
        control.value = "20";
        control.dispatchEvent(new Event("input"));
        const after = located().model,
          sharesTransform = wfBench.stage.draws.some(
            (d) => d.part === "Service cap" && d.model === after
          );
        control.value = "0";
        control.dispatchEvent(new Event("input"));
        return { turned: before[0] !== after[0], sharesTransform };
      });
      assert.deepEqual(pose, { turned: true, sharesTransform: true });
      await p.locator("#measure").uncheck();
      assert.equal(await p.locator(".piece-label").count(), 0);
      await p.locator("#measure").check();
    }
    await p.locator("#heraldry > summary").click();
    for (const [kind, id] of [
      ["SSI", "tioh-6377"],
      ["DUI", "tioh-6379"],
    ]) {
      await p.selectOption("#heraldType", kind);
      await p.fill("#unitSearch", "1 Infantry Division");
      await p.selectOption("#unitResults", id);
      await p.waitForFunction(
        (id) =>
          JSON.parse(localStorage.getItem("wfu-profile")).insignia.includes(id),
        id
      );
    }
    assert.deepEqual(remote, []);
    assert.deepEqual(errors, []);
    assert.equal(await p.evaluate(() => wfBench.gl.getError()), 0);
    console.log(
      "Both cap guides, master switch and offline 1ID SSI/DUI passed"
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
