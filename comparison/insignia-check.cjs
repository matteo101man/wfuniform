const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 1200, height: 820 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:4178");
    await p.locator("#skipProfile").click();
    await p.waitForFunction(() => window.wfBench);
    await p.locator("#heraldry > summary").click();
    for (const [kind, id] of [
      ["SSI", "1cd-ssi"],
      ["DUI", "41ibct-dui"],
      ["RDI", "amedd-rdi"],
    ]) {
      await p.selectOption("#heraldType", kind);
      await p.selectOption("#unitResults", id);
      await p.waitForFunction(
        (id) =>
          JSON.parse(localStorage.getItem("wfu-profile")).insignia?.includes(
            id
          ),
        id
      );
    }
    await p.evaluate(() => {
      wfBench.stage.target = [85, 1380, 0];
      wfBench.stage.eye = [770, 1630, 890];
      wfBench.stage.request();
    });
    await p.waitForTimeout(350);
    await p.screenshot({ path: "comparison/unit-insignia.png" });
    assert.equal(await p.evaluate(() => wfBench.gl.getError()), 0);
    await p.reload();
    await p.waitForFunction(
      () => document.querySelector("#unitResults")?.value === "1cd-ssi"
    );
    await p.selectOption("#variant", "FB");
    await p.waitForFunction(
      () =>
        document.querySelector("#loading").hidden &&
        document.querySelector("#heraldType").value === "RDI"
    );
    assert.deepEqual(errors, []);
    console.log(
      "All three local heraldry types, persistence and Class B eligibility passed"
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

