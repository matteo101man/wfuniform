const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 1024, height: 920 } }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:4178");
    await p.locator("#skipProfile").click();
    await p.waitForFunction(() => window.wfBench);
    await p.locator("#qualPanel summary").click();
    const count = async (id, n) =>
      p.locator(id).evaluate((el, n) => {
        el.value = n;
        el.dispatchEvent(new Event("change"));
      }, n);
    await count("#serviceCount", "3");
    await count("#overseasCount", "2");
    await p.selectOption("#qualLevel", "Expert");
    await p.selectOption("#skillBadge", "airassault");
    const guide = async (text) =>
      p.waitForFunction(
        (text) =>
          document.querySelector("#guideOptions").textContent.includes(text),
        text
      );
    await p.selectOption("#secondClasp", "pistol");
    await p.selectOption("#thirdClasp", "grenade");
    await guide("Grenade clasp");
    await guide("Pistol clasp");
    await guide("Expert qualification");
    await guide("Air Assault");
    await guide("Service stripes");
    await guide("Overseas bars");
    for (const [name, eye, target] of [
      ["sleeve-stripes", [694, 1040, 220], [218, 1035, 0]],
      ["qualification-badges", [100, 1380, 640], [90, 1330, 0]],
    ]) {
      await p.evaluate(
        ([e, t]) => {
          Object.assign(wfBench.stage, { eye: e, target: t });
          wfBench.stage.request();
        },
        [eye, target]
      );
      await p.waitForTimeout(400);
      await p
        .locator("canvas")
        .screenshot({ path: "comparison/" + name + ".png" });
    }
    await p.selectOption("#service-grade", "o3", { force: true });
    await guide("Officer sleeve braid");
    assert(await p.locator("#serviceCount").isDisabled());
    assert(await p.locator("#qualLevel").isDisabled());
    await p.selectOption("#variant", "FB");
    await p.waitForFunction(() => document.querySelector("#loading").hidden);
    await guide("Air Assault");
    for (const id of ["barsRow", "stripesRow", "levelRow", "claspRow"])
      assert.equal(await p.locator("#" + id).isVisible(), false);
    await p.selectOption("#variant", "FA");
    await p.waitForFunction(() => document.querySelector("#loading").hidden);
    await guide("Officer sleeve braid");
    await p.selectOption("#service-grade", "sgt", { force: true });
    await guide("Expert qualification");
    assert(await p.locator("#officerBraid").isDisabled());
    await p.reload();
    await p.waitForFunction(() => window.wfBench);
    assert.equal(await p.locator("#qualLevel").inputValue(), "Expert");
    assert.equal(await p.locator("#overseasCount").inputValue(), "2");
    assert.equal(await p.evaluate(() => wfBench.gl.getError()), 0);
    assert.deepEqual(errors, []);
    console.log(
      "Sleeve devices, chest badges, eligibility and persistence passed"
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
