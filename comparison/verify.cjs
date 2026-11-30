const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 960, height: 780 } });
    p.on("pageerror", (e) => console.log(e.message));
    await p.goto("http://127.0.0.1:4178");
    await p.waitForFunction(() => window.wfBench);
    for (const v of ["MA", "MB", "FA", "FB"]) {
      await p.selectOption("#variant", v);
      await p.waitForFunction(() => document.querySelector("#loading").hidden);
      await p.evaluate(() => {
        let s = wfBench.stage;
        s.target = [0, 875, 0];
        s.eye = [0, 1060, 3990];
        s.request();
      });
      await p.waitForTimeout(450);
      await p
        .locator("canvas")
        .screenshot({ path: "comparison/" + v + ".png" });
      if (v === "MA") {
        await p.evaluate(() => {
          let s = wfBench.stage;
          s.eye = [2000, 1370, 5];
          s.target = [0, 1200, 0];
          s.request();
        });
        await p.waitForTimeout(400);
        await p
          .locator("canvas")
          .screenshot({ path: "comparison/profile.png" });
      }
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
