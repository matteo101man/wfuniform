const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
    await p.goto("http://127.0.0.1:4178");
    await p.locator("#skipProfile").click();
    await p.waitForFunction(() => window.wfBench);
    await p.click("#inspectPlate");
    await p.waitForFunction(
      () => [...document.querySelectorAll(".piece-label")].some(n => !n.hidden && n.textContent === "3 in")
    );
    const margins = await p.locator("#margins").innerText();
    const values = margins.match(/\d+\.\d+/g);
    assert.equal(values[0], values[1]);
    await p.waitForTimeout(450);
    await p.screenshot({ path: "comparison/nameplate-width.png" });
    await p.click("#plateHeight");
    await p.waitForFunction(
      () => [...document.querySelectorAll(".piece-label")].some(n => !n.hidden && n.textContent === "1 in")
    );
    await p.locator("#measure").check();
    await p.click("#rackView");
    await p.waitForFunction(
      () => [...document.querySelectorAll(".piece-label")].some(n => !n.hidden && n.textContent === "⅛ in")
    );
    console.log(
      "Nameplate width, height, centering and return to rack passed.",
      margins
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
