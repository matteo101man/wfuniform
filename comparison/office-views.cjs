const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 1024, height: 920 } });
    await p.goto("http://127.0.0.1:4178");
    await p.waitForFunction(() => window.wfBench);
    for (const key of ["MA", "MB", "FA", "FB"]) {
      await p.selectOption("#variant", key);
      await p.waitForFunction(() => document.querySelector("#loading").hidden);
      await p.evaluate(() => {
        const s = wfBench.stage;
        s.target = [0, 1080, 0];
        s.eye = [0, 1200, 3160];
        s.request();
      });
      await p.waitForTimeout(600);
      await p
        .locator("canvas")
        .screenshot({ path: "comparison/office-" + key + ".png" });
    }
  } finally {
    await b.close();
  }
})();
